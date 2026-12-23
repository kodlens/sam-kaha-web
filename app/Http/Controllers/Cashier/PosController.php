<?php

namespace App\Http\Controllers\Cashier;

use App\Http\Controllers\Controller;
use App\Models\CashierShift;
use App\Models\Category;
use App\Models\DiscountType;
use App\Models\HeldCart;
use App\Models\Prescription;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\ProductUnit;
use App\Models\StatutoryDiscountLog;
use App\Models\StockMovement;
use App\Models\Transaction;
use App\Models\TransactionItem;
use App\Models\UnitOfMeasure;
use App\Services\FefoInventoryService;
use App\Services\PhilippineDiscountService;
use App\Services\SalesReturnService;
use Carbon\Carbon;
use Exception;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class PosController extends Controller
{
    public function __construct(
        protected FefoInventoryService $fefoService,
        protected PhilippineDiscountService $discountService,
        protected SalesReturnService $returnService
    ) {}

    /**
     * Display the POS terminal.
     */
    public function index(Request $request): Response
    {
        $user = $request->user();
        $activeShift = $user->activeShift();

        // Disabled auto-creation of ADMIN-TERM shift so Admin accounts never silently open cash drawers:
        // if ($user->isAdmin() && ! $activeShift) {
        //     $activeShift = CashierShift::create([
        //         'cashier_id' => $user->id,
        //         'device_terminal_id' => 'ADMIN-TERM',
        //         'opening_float' => 2000.00,
        //         'expected_cash' => 2000.00,
        //         'status' => 'open',
        //         'opened_at' => Carbon::now(),
        //         'notes' => 'Administrator POS session active.',
        //     ]);
        // }

        if ($activeShift) {
            $activeShift->load(['cashDrops']);
        }

        // Active product categories with active product counts for POS filter pills
        $categories = Category::active()
            ->withCount(['products' => fn ($q) => $q->where('is_active', true)])
            ->orderBy('sort_order', 'asc')
            ->orderBy('name', 'asc')
            ->get();

        // Discount options (SC, PWD, Solo Parent, etc.)
        $discountTypes = DiscountType::where('is_active', true)->get();

        // Cashier's held carts
        $heldCarts = HeldCart::where('cashier_id', $user->id)
            ->latest()
            ->get();

        return Inertia::render('cashier/pos', [
            'cashier' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->role,
            ],
            'shift' => $activeShift,
            // Products start empty and are fetched on-demand in real time (Enter / Category click)
            'products' => [],
            'categories' => $categories,
            'discountTypes' => $discountTypes,
            'heldCarts' => $heldCarts,
        ]);
    }

    /**
     * Fetch products and real-time available stock on demand (Enter search, barcode scan, or category filter).
     */
    public function searchProducts(Request $request): JsonResponse
    {
        $query = trim((string) $request->input('query', ''));
        $department = (string) $request->input('department', 'all');
        $category = (string) $request->input('category', 'all');
        $mode = (string) $request->input('mode', 'search');

        $today = now()->toDateString();

        $stockConstraint = function ($q) use ($today) {
            $q->whereIn('status', ['active', 'near_expiry'])
                ->where('quantity_remaining', '>', 0)
                ->where('expiry_date', '>', $today);
        };

        // 1. When Enter is pressed with a non-empty query, check for an exact barcode match first
        //    (across all departments so scanning any item always works immediately).
        if ($mode === 'enter' && $query !== '') {
            $exactProduct = Product::with(['units.unitOfMeasure', 'productCategory', 'location:id,name,is_active'])
                ->withSum(['batches as total_stock_base' => $stockConstraint], 'quantity_remaining')
                ->where('is_active', true)
                ->where(function ($q) use ($query) {
                    $q->whereRaw('LOWER(barcode) = ?', [mb_strtolower($query)])
                        ->orWhereHas('units', function ($uq) use ($query) {
                            $uq->whereRaw('LOWER(barcode) = ?', [mb_strtolower($query)]);
                        });
                })
                ->first();

            if ($exactProduct) {
                $exactProduct->total_stock_base = $exactProduct->track_batch_expiry
                    ? (int) ($exactProduct->total_stock_base ?? 0)
                    : max(0, (int) $exactProduct->stock_quantity);

                $lowerQuery = mb_strtolower($query);
                $matchedUnit = $exactProduct->units->first(
                    fn ($u) => $u->barcode && mb_strtolower($u->barcode) === $lowerQuery
                ) ?? $exactProduct->units->firstWhere('is_base_unit', true) ?? $exactProduct->units->first();

                if ($matchedUnit && $matchedUnit->unitOfMeasure) {
                    return response()->json([
                        'barcode_match' => [
                            'product' => $exactProduct,
                            'unit_of_measure_id' => $matchedUnit->unit_of_measure_id,
                        ],
                        'products' => [],
                    ]);
                }
            }
        }

        // 2. Standard keyword / department / category query with single-query real-time stock sum
        $productsQuery = Product::with(['units.unitOfMeasure', 'productCategory', 'location:id,name,is_active'])
            ->withSum(['batches as total_stock_base' => $stockConstraint], 'quantity_remaining')
            ->where('is_active', true);

        if ($department !== '' && $department !== 'all' && in_array($department, ['medicine', 'grocery', 'medical_supply'], true)) {
            $productsQuery->where('product_type', $department);
        }

        if ($category !== '' && $category !== 'all') {
            $productsQuery->where(function ($q) use ($category) {
                $q->where('category', $category)
                    ->orWhereHas('productCategory', fn ($cq) => $cq->where('name', $category));
            });
        }

        if ($query !== '') {
            $productsQuery->where(function ($q) use ($query) {
                $q->where('brand_name', 'like', "%{$query}%")
                    ->orWhere('generic_name', 'like', "%{$query}%")
                    ->orWhere('sku', 'like', "%{$query}%")
                    ->orWhere('barcode', 'like', "%{$query}%")
                    ->orWhere('dosage_strength', 'like', "%{$query}%")
                    ->orWhere('category', 'like', "%{$query}%")
                    ->orWhereHas('productCategory', fn ($cq) => $cq->where('name', 'like', "%{$query}%"))
                    ->orWhereHas('location', fn ($lq) => $lq->where('name', 'like', "%{$query}%"))
                    ->orWhereHas('units', fn ($uq) => $uq->where('barcode', 'like', "%{$query}%"));
            });
        }

        $results = $productsQuery
            ->orderBy('brand_name', 'asc')
            ->limit(60)
            ->get()
            ->map(function ($product) {
                $product->total_stock_base = $product->track_batch_expiry
                    ? (int) ($product->total_stock_base ?? 0)
                    : max(0, (int) $product->stock_quantity);

                return $product;
            });

        return response()->json([
            'barcode_match' => null,
            'products' => $results,
        ]);
    }

    /**
     * Process checkout & complete transaction.
     */
    public function checkout(Request $request): JsonResponse|RedirectResponse
    {
        $user = $request->user();
        $shift = $user->activeShift();

        // Disabled auto-creation of ADMIN-TERM shift on checkout:
        // if (! $shift && $user->isAdmin()) {
        //     $shift = CashierShift::create([
        //         'cashier_id' => $user->id,
        //         'device_terminal_id' => 'ADMIN-TERM',
        //         'opening_float' => 2000.00,
        //         'expected_cash' => 2000.00,
        //         'status' => 'open',
        //         'opened_at' => Carbon::now(),
        //         'notes' => 'Administrator POS session active.',
        //     ]);
        // }

        if (! $shift) {
            if ($request->wantsJson()) {
                return response()->json([
                    'success' => false,
                    'error' => 'Cannot process transaction without an active open shift. Please open a shift first.',
                ], 422);
            }
            return back()->with('error', 'Cannot process transaction without an active open shift. Please open a shift first.');
        }

        $validated = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'exists:products,id'],
            'items.*.unit_of_measure_id' => ['required', 'exists:units_of_measure,id'],
            // conversion_factor & unit_price are accepted for backward compatibility but ignored;
            // the server always uses the values stored in product_units.
            'items.*.conversion_factor' => ['nullable', 'integer', 'min:1'],
            'items.*.quantity' => ['required', 'integer', 'min:1'],
            'items.*.unit_price' => ['nullable', 'numeric', 'min:0'],
            // Optional cashier price override for this sale only. The product's catalog
            // price in product_units is never modified.
            'items.*.price_override' => ['nullable', 'numeric', 'min:0.01', 'max:9999999'],
            'items.*.discount_type' => ['nullable', 'in:fixed,percent'],
            'items.*.discount_value' => ['nullable', 'numeric', 'min:0'],
            'order_discount_type' => ['nullable', 'in:fixed,percent'],
            'order_discount_value' => ['nullable', 'numeric', 'min:0'],
            'discount_type_id' => ['nullable', 'exists:discount_types,id'],
            'customer_name' => ['nullable', 'string', 'max:150'],
            'customer_id_number' => ['nullable', 'string', 'max:100'],
            'customer_booklet_number' => ['nullable', 'string', 'max:100'],
            'payment_method' => ['required', 'in:cash,gcash,maya,card'],
            'payment_reference' => ['nullable', 'string', 'max:100'],
            'paid_amount' => ['required', 'numeric', 'min:0'],
            // Prescription fields (if cart contains Rx medicines)
            'doctor_name' => ['nullable', 'string', 'max:150'],
            'doctor_license_no' => ['nullable', 'string', 'max:100'],
            'doctor_ptr_no' => ['nullable', 'string', 'max:100'],
            'patient_name' => ['nullable', 'string', 'max:150'],
            'patient_age' => ['nullable', 'integer', 'min:0', 'max:150'],
            'patient_address' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:500'],
            // Optional exchange: items returned from a past sale, credited toward this sale.
            'return' => ['nullable', 'array'],
            'return.transaction_id' => ['required_with:return', 'integer', 'exists:transactions,id'],
            'return.reason' => ['nullable', 'string', 'max:255'],
            'return.items' => ['required_with:return', 'array', 'min:1'],
            'return.items.*.transaction_item_id' => ['required', 'integer', 'exists:transaction_items,id'],
            'return.items.*.quantity' => ['required', 'integer', 'min:1'],
            'return.items.*.disposition' => ['required', 'in:restock,waste'],
        ]);

        DB::beginTransaction();

        try {
            // Generate official sequential invoice number: INV-YYYYMMDD-XXXX
            $datePrefix = Carbon::now()->format('Ymd');
            $latestToday = Transaction::where('invoice_number', 'like', "INV-{$datePrefix}-%")
                ->orderByDesc('id')
                ->lockForUpdate()
                ->first();

            $nextSeq = 1;
            if ($latestToday && preg_match('/-(\d+)$/', $latestToday->invoice_number, $matches)) {
                $nextSeq = (int) $matches[1] + 1;
            }

            $invoiceNumber = 'INV-' . $datePrefix . '-' . str_pad($nextSeq, 4, '0', STR_PAD_LEFT);

            // Fetch products and verify items
            $discountType = ! empty($validated['discount_type_id'])
                ? DiscountType::find($validated['discount_type_id'])
                : null;

            $requiresPrescription = false;

            // Resolve every line against the database. Price and conversion factor are
            // taken from product_units; the only client-supplied price accepted is an
            // explicit `price_override`, which applies to this sale only.
            $calculationItems = [];
            $resolvedItems = [];
            $neededBaseUnitsPerProduct = [];

            foreach ($validated['items'] as $itemData) {
                $product = Product::findOrFail($itemData['product_id']);

                if (! $product->is_active) {
                    throw new Exception("'{$product->brand_name}' is inactive and cannot be sold.");
                }

                $productUnit = ProductUnit::with('unitOfMeasure')
                    ->where('product_id', $product->id)
                    ->where('unit_of_measure_id', $itemData['unit_of_measure_id'])
                    ->first();

                if (! $productUnit) {
                    throw new Exception("'{$product->brand_name}' is not sold in the selected packaging unit.");
                }

                if ($product->requires_prescription) {
                    $requiresPrescription = true;
                }

                $qty = (int) $itemData['quantity'];
                $conversionFactor = max(1, (int) $productUnit->conversion_factor);
                $unitPrice = round((float) $productUnit->price, 2);

                if (isset($itemData['price_override']) && $itemData['price_override'] !== null) {
                    $unitPrice = round((float) $itemData['price_override'], 2);
                }

                $lineGross = round($unitPrice * $qty, 2);

                $itemDiscountType = isset($itemData['discount_type']) && $itemData['discount_type'] === 'fixed'
                    ? 'fixed'
                    : 'percent';
                $itemDiscountValue = isset($itemData['discount_value'])
                    ? max(0.0, (float) $itemData['discount_value'])
                    : 0.0;

                if ($itemDiscountType === 'percent' && $itemDiscountValue > 100.0) {
                    throw new Exception("Discount percentage for '{$product->brand_name}' cannot exceed 100%.");
                }
                if ($itemDiscountType === 'fixed' && $itemDiscountValue > $lineGross) {
                    throw new Exception(
                        "Discount amount for '{$product->brand_name}' (₱" . number_format($itemDiscountValue, 2) . ') cannot exceed line subtotal (₱' . number_format($lineGross, 2) . ').'
                    );
                }

                $neededBaseUnitsPerProduct[$product->id] = ($neededBaseUnitsPerProduct[$product->id] ?? 0)
                    + ($qty * $conversionFactor);

                $resolvedItems[] = [
                    'product' => $product,
                    'uom' => $productUnit->unitOfMeasure,
                    'quantity' => $qty,
                    'conversion_factor' => $conversionFactor,
                    'unit_price' => $unitPrice,
                ];

                $calculationItems[] = [
                    'product_id' => $product->id,
                    'price' => $unitPrice,
                    'quantity' => $qty,
                    'is_vatable' => (bool) $product->is_vatable,
                    'sc_pwd_discountable' => (bool) $product->sc_pwd_discountable,
                    'item_discount_type' => $itemDiscountType,
                    'item_discount_value' => $itemDiscountValue,
                ];
            }

            // Validate stock per product (sums all packaging lines of the same product,
            // e.g. 1 Box + 3 Pieces of the same medicine).
            foreach ($neededBaseUnitsPerProduct as $productId => $neededBaseUnits) {
                $targetProduct = collect($resolvedItems)->firstWhere('product.id', $productId)['product'];

                if ($targetProduct->track_batch_expiry) {
                    $availableStock = (int) ProductBatch::where('product_id', $productId)
                        ->whereIn('status', ['active', 'near_expiry'])
                        ->where('quantity_remaining', '>', 0)
                        ->where('expiry_date', '>', now()->toDateString())
                        ->sum('quantity_remaining');
                } else {
                    $availableStock = max(0, (int) $targetProduct->stock_quantity);
                }

                if ($neededBaseUnits > $availableStock) {
                    throw new Exception("Cannot dispense '{$targetProduct->brand_name}': Insufficient stock. Requested {$neededBaseUnits} base units, but only {$availableStock} are available.");
                }
            }

            // Run Philippine BIR Tax & Discount Formula
            $orderDiscountType = isset($validated['order_discount_type']) && $validated['order_discount_type'] === 'fixed'
                ? 'fixed'
                : 'percent';
            $orderDiscountValue = isset($validated['order_discount_value'])
                ? max(0.0, (float) $validated['order_discount_value'])
                : 0.0;

            $grossCartTotal = array_reduce(
                $calculationItems,
                fn (float $carry, array $c): float => $carry + ((float) $c['price'] * (int) $c['quantity']),
                0.0
            );

            if ($orderDiscountType === 'percent' && $orderDiscountValue > 100.0) {
                throw new Exception('All-items discount percentage cannot exceed 100%.');
            }
            if ($orderDiscountType === 'fixed' && $orderDiscountValue > round($grossCartTotal, 2)) {
                throw new Exception(
                    'All-items discount (₱' . number_format($orderDiscountValue, 2) . ') cannot exceed cart gross subtotal (₱' . number_format($grossCartTotal, 2) . ').'
                );
            }

            $discountCode = $discountType ? ($discountType->is_statutory ? 'SC' : $discountType->code) : 'NONE';
            $customPercentage = $discountType ? (float) $discountType->percentage : 0.0;
            $discountResult = $this->discountService->calculate(
                $calculationItems,
                $discountCode,
                $customPercentage,
                $orderDiscountType,
                $orderDiscountValue
            );

            $totalAmount = (float) $discountResult['net_payable'];
            $paidAmount = (float) $validated['paid_amount'];

            // Exchange: price the returned items server-side and apply them as credit.
            $pricedReturn = null;
            $returnCredit = 0.0;
            if (! empty($validated['return'])) {
                $pricedReturn = $this->returnService->validateAndPrice(
                    (int) $validated['return']['transaction_id'],
                    $validated['return']['items']
                );
                $returnCredit = $pricedReturn['total_credit'];

                if (round($totalAmount, 2) < $returnCredit) {
                    throw new Exception('New items (₱' . number_format($totalAmount, 2) . ') must be worth at least the return credit (₱' . number_format($returnCredit, 2) . ').');
                }
            }

            $amountDue = round($totalAmount - $returnCredit, 2);

            if ($paidAmount < $amountDue && $validated['payment_method'] === 'cash') {
                throw new Exception('Paid amount ₱' . number_format($paidAmount, 2) . ' is less than total amount due ₱' . number_format($amountDue, 2) . '.');
            }

            $changeAmount = max(0, round($paidAmount - $amountDue, 2));

            // Create Transaction record
            $transaction = Transaction::create([
                'invoice_number' => $invoiceNumber,
                'cashier_shift_id' => $shift->id,
                'cashier_id' => $user->id,
                'subtotal' => $discountResult['gross_total'],
                'vatable_sales' => $discountResult['vatable_sales'],
                'vat_exempt_sales' => $discountResult['vat_exempt_sales'],
                'vat_amount' => $discountResult['vat_amount'],
                'vat_relief_amount' => $discountResult['vat_relief_amount'],
                'discount_amount' => $discountResult['discount_total'],
                'discount_type_id' => $discountType?->id,
                'customer_name' => $validated['customer_name'] ?? null,
                'customer_id_number' => $validated['customer_id_number'] ?? null,
                'customer_booklet_number' => $validated['customer_booklet_number'] ?? null,
                'total_amount' => $totalAmount,
                'return_credit_amount' => $returnCredit,
                'paid_amount' => $paidAmount,
                'change_amount' => $changeAmount,
                'payment_method' => $validated['payment_method'],
                'payment_reference' => $validated['payment_reference'] ?? null,
                'status' => 'completed',
                'notes' => $validated['notes'] ?? null,
            ]);

            // Save items & execute FEFO inventory deduction
            foreach ($resolvedItems as $index => $line) {
                $product = $line['product'];
                $uom = $line['uom'];

                $conversionFactor = $line['conversion_factor'];
                $qty = $line['quantity'];
                $qtyInBaseUnits = $qty * $conversionFactor;
                $unitPrice = $line['unit_price'];
                $itemSubtotal = round($unitPrice * $qty, 2);

                $firstBatchId = null;

                if ($product->track_batch_expiry) {
                    // Execute FEFO stock deduction (medicines & perishable items)
                    $allocations = $this->fefoService->deductFefo(
                        product: $product,
                        quantityInBaseUnits: $qtyInBaseUnits,
                        uom: $uom,
                        transactedQty: $qty,
                        referenceId: $transaction->invoice_number,
                        user: $user,
                        notes: "Dispensed via {$transaction->invoice_number}"
                    );

                    $firstBatchId = ! empty($allocations) ? $allocations[0]['batch_id'] : null;
                } else {
                    // Direct simple-stock deduction for standard groceries & supplies + Stock Card log
                    $lockedProduct = Product::where('id', $product->id)->lockForUpdate()->firstOrFail();
                    $balanceBefore = max(0, (int) $lockedProduct->stock_quantity);

                    if ($balanceBefore < $qtyInBaseUnits) {
                        throw new Exception("Cannot dispense '{$lockedProduct->brand_name}': Insufficient stock ({$balanceBefore} available).");
                    }

                    $balanceAfter = $balanceBefore - $qtyInBaseUnits;
                    $lockedProduct->update(['stock_quantity' => $balanceAfter]);

                    StockMovement::create([
                        'product_id' => $product->id,
                        'product_batch_id' => null,
                        'unit_of_measure_id' => $uom->id,
                        'movement_type' => 'sale',
                        'quantity' => $qty,
                        'quantity_in_base_units' => -$qtyInBaseUnits,
                        'balance_before' => $balanceBefore,
                        'balance_after' => $balanceAfter,
                        'reference_type' => 'transaction',
                        'reference_id' => $transaction->invoice_number,
                        'user_id' => $user->id,
                        'notes' => "POS Sale via {$transaction->invoice_number}",
                    ]);
                }

                $processedLine = $discountResult['items'][$index] ?? [];
                $manualLineDiscount = round((float) ($processedLine['manual_discount_amount'] ?? 0.0), 2);
                $itemTotalAmount = round(max(0.0, $itemSubtotal - $manualLineDiscount), 2);

                TransactionItem::create([
                    'transaction_id' => $transaction->id,
                    'product_id' => $product->id,
                    'product_batch_id' => $firstBatchId,
                    'unit_of_measure_id' => $uom->id,
                    'conversion_factor' => $conversionFactor,
                    'quantity' => $qty,
                    'quantity_in_base_units' => $qtyInBaseUnits,
                    'unit_price' => $unitPrice,
                    'subtotal' => $itemSubtotal,
                    'discount_amount' => $manualLineDiscount,
                    'total_amount' => $itemTotalAmount,
                    'is_vatable' => $product->is_vatable,
                    'sc_pwd_discountable' => $product->sc_pwd_discountable,
                ]);
            }

            // Save Prescription details if provided
            if (! empty($validated['doctor_name']) && ! empty($validated['patient_name'])) {
                Prescription::create([
                    'transaction_id' => $transaction->id,
                    'doctor_name' => $validated['doctor_name'],
                    'doctor_license_no' => $validated['doctor_license_no'] ?? 'N/A',
                    'doctor_ptr_no' => $validated['doctor_ptr_no'] ?? null,
                    'patient_name' => $validated['patient_name'],
                    'patient_age' => $validated['patient_age'] ?? null,
                    'patient_address' => $validated['patient_address'] ?? null,
                ]);
            }

            // Log BIR Statutory discount if applicable (only statutory SC/PWD portion)
            $statutoryDiscountAmount = (float) ($discountResult['statutory_discount_total'] ?? $discountResult['discount_total']);
            if ($discountType && $discountType->is_statutory && $statutoryDiscountAmount > 0) {
                StatutoryDiscountLog::create([
                    'discount_type_id' => $discountType->id,
                    'customer_name' => $validated['customer_name'] ?? 'Senior/PWD Customer',
                    'id_number' => $validated['customer_id_number'] ?? 'N/A',
                    'booklet_number' => $validated['customer_booklet_number'] ?? null,
                    'gross_amount' => $discountResult['gross_total'],
                    'vat_exempt_amount' => $discountResult['vat_exempt_sales'],
                    'vat_relief_amount' => $discountResult['vat_relief_amount'],
                    'discount_amount' => $statutoryDiscountAmount,
                    'net_amount' => $totalAmount,
                    'cashier_name' => $user->name,
                    'cashier_id' => $user->id,
                    'recorded_at' => Carbon::now(),
                ]);
            }

            // Record the return (restocks resellable items) linked to this exchange sale.
            if ($pricedReturn) {
                $this->returnService->record(
                    $pricedReturn,
                    $transaction,
                    $user,
                    $shift,
                    $validated['return']['reason'] ?? null
                );
            }

            // Update Cashier Shift drawer sales totals. Only newly collected money counts;
            // the return credit is not new cash.
            if ($validated['payment_method'] === 'cash') {
                $shift->cash_sales_total = (float) $shift->cash_sales_total + $amountDue;
            } else {
                $shift->non_cash_sales_total = (float) $shift->non_cash_sales_total + $amountDue;
            }
            $shift->recalculateTotals();

            DB::commit();

            // Load transaction details for thermal receipt payload
            $transaction->load([
                'items.product',
                'items.unitOfMeasure',
                'prescription',
                'cashier',
                'exchangeReturn.originalTransaction:id,invoice_number',
            ]);

            if ($request->wantsJson()) {
                return response()->json([
                    'success' => true,
                    'message' => 'Transaction completed successfully!',
                    'transaction' => $transaction,
                ]);
            }

            return redirect()->route('cashier.pos')->with('success', 'Transaction #' . $transaction->invoice_number . ' completed.');
        } catch (Exception $e) {
            DB::rollBack();

            if ($request->wantsJson()) {
                return response()->json([
                    'success' => false,
                    'error' => $e->getMessage(),
                ], 422);
            }

            return back()->with('error', $e->getMessage());
        }
    }

    /**
     * Transaction history for the logged-in cashier (JSON, used by the POS History drawer).
     * Only the cashier's own sales are returned, filtered by a single day.
     */
    public function transactionHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'search' => ['nullable', 'string', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);

        $day = ! empty($validated['date'])
            ? Carbon::createFromFormat('Y-m-d', $validated['date'])
            : Carbon::today();

        $baseQuery = Transaction::query()
            ->where('cashier_id', $request->user()->id)
            ->whereBetween('created_at', [$day->copy()->startOfDay(), $day->copy()->endOfDay()]);

        $search = trim((string) ($validated['search'] ?? ''));
        if ($search !== '') {
            $baseQuery->where(function ($q) use ($search) {
                $q->where('invoice_number', 'like', "%{$search}%")
                    ->orWhere('customer_name', 'like', "%{$search}%")
                    ->orWhere('payment_reference', 'like', "%{$search}%");
            });
        }

        $summary = (clone $baseQuery)
            ->where('status', 'completed')
            ->selectRaw("
                COUNT(*) as count,
                COALESCE(SUM(total_amount - return_credit_amount), 0) as total,
                COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN total_amount - return_credit_amount ELSE 0 END), 0) as cash,
                COALESCE(SUM(CASE WHEN payment_method <> 'cash' THEN total_amount - return_credit_amount ELSE 0 END), 0) as cashless
            ")
            ->first();

        $transactions = (clone $baseQuery)
            ->with([
                'cashier:id,name',
                'prescription',
                'items.product:id,sku,brand_name,generic_name,dosage_strength,dosage_form,is_vatable',
                'items' => fn ($q) => $q->withSum('returnItems as returned_quantity', 'quantity'),
                'items.unitOfMeasure:id,name,short_code',
                'exchangeReturn.originalTransaction:id,invoice_number',
            ])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(20);

        return response()->json([
            'success' => true,
            'date' => $day->toDateString(),
            'summary' => [
                'count' => (int) ($summary->count ?? 0),
                'total' => round((float) ($summary->total ?? 0), 2),
                'cash' => round((float) ($summary->cash ?? 0), 2),
                'cashless' => round((float) ($summary->cashless ?? 0), 2),
            ],
            'transactions' => $transactions->items(),
            'current_page' => $transactions->currentPage(),
            'last_page' => $transactions->lastPage(),
            'total' => $transactions->total(),
        ]);
    }

    /**
     * Products sold by the logged-in cashier on a single day (JSON for the cashier Sales Report).
     */
    public function salesReport(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
        ]);

        $day = ! empty($validated['date'])
            ? Carbon::createFromFormat('Y-m-d', $validated['date'])
            : Carbon::today();

        $txTable = (new Transaction)->getTable();
        $itemTable = (new TransactionItem)->getTable();

        $txQuery = Transaction::query()
            ->where('cashier_id', $request->user()->id)
            ->where('status', 'completed')
            ->whereBetween('created_at', [$day->copy()->startOfDay(), $day->copy()->endOfDay()]);

        $txCount = (clone $txQuery)->count();
        // Money actually collected: exchange credit from a return is not new revenue.
        $collected = DB::raw('total_amount - return_credit_amount');
        $txTotal = (float) (clone $txQuery)->sum($collected);
        $cashTotal = (float) (clone $txQuery)->where('payment_method', 'cash')->sum($collected);
        $cashlessTotal = (float) (clone $txQuery)->where('payment_method', '!=', 'cash')->sum($collected);

        $rows = TransactionItem::query()
            ->join($txTable, "{$txTable}.id", '=', "{$itemTable}.transaction_id")
            ->where("{$txTable}.cashier_id", $request->user()->id)
            ->where("{$txTable}.status", 'completed')
            ->whereBetween("{$txTable}.created_at", [$day->copy()->startOfDay(), $day->copy()->endOfDay()])
            ->select([
                "{$itemTable}.id",
                "{$itemTable}.transaction_id",
                "{$itemTable}.product_id",
                "{$itemTable}.unit_of_measure_id",
                "{$itemTable}.quantity",
                "{$itemTable}.unit_price",
                "{$itemTable}.subtotal",
                "{$itemTable}.discount_amount",
                "{$itemTable}.total_amount",
                "{$txTable}.invoice_number",
                "{$txTable}.payment_method",
                "{$txTable}.payment_reference",
                "{$txTable}.created_at as sold_at",
            ])
            ->orderByDesc("{$txTable}.created_at")
            ->orderByDesc("{$txTable}.id")
            ->orderBy("{$itemTable}.id")
            ->get();

        $products = Product::query()
            ->whereIn('id', $rows->pluck('product_id')->unique())
            ->get(['id', 'sku', 'brand_name', 'generic_name', 'dosage_strength', 'dosage_form'])
            ->keyBy('id');

        $units = UnitOfMeasure::query()
            ->whereIn('id', $rows->pluck('unit_of_measure_id')->unique())
            ->get(['id', 'name', 'short_code'])
            ->keyBy('id');

        $items = $rows->map(fn ($row) => [
            'key' => (int) $row->id,
            'transaction_id' => (int) $row->transaction_id,
            'invoice_number' => $row->invoice_number,
            'sold_at' => $row->sold_at ? Carbon::parse($row->sold_at)->toIso8601String() : null,
            'payment_method' => $row->payment_method ?? 'cash',
            'payment_reference' => $row->payment_reference,
            'product_id' => (int) $row->product_id,
            'unit_of_measure_id' => (int) $row->unit_of_measure_id,
            'product' => $products->get($row->product_id),
            'unit_of_measure' => $units->get($row->unit_of_measure_id),
            'quantity' => (float) $row->quantity,
            'unit_price' => round((float) $row->unit_price, 2),
            'gross' => round((float) $row->subtotal, 2),
            'discount' => round((float) $row->discount_amount, 2),
            'total' => round((float) $row->total_amount, 2),
        ])->values();

        return response()->json([
            'success' => true,
            'date' => $day->toDateString(),
            'summary' => [
                'transactions' => $txCount,
                'items_qty' => (float) $items->sum('quantity'),
                'gross' => round((float) $items->sum('gross'), 2),
                'discount' => round((float) $items->sum('discount'), 2),
                'net' => round((float) $items->sum('total'), 2),
                'transactions_total' => round($txTotal, 2),
                'cash_total' => round($cashTotal, 2),
                'cashless_total' => round($cashlessTotal, 2),
            ],
            'products' => $items,
        ]);
    }

    /**
     * Park/Hold current cart.
     */
    public function holdCart(Request $request): JsonResponse|RedirectResponse
    {
        $validated = $request->validate([
            'cart_reference' => ['required', 'string', 'max:100'],
            'cart_data' => ['required', 'array', 'min:1'],
            'order_discount_type' => ['nullable', 'in:fixed,percent'],
            'order_discount_value' => ['nullable', 'numeric', 'min:0'],
        ]);

        $orderDiscType = isset($validated['order_discount_type']) && $validated['order_discount_type'] === 'fixed'
            ? 'fixed'
            : 'percent';
        $orderDiscValue = isset($validated['order_discount_value'])
            ? max(0.0, (float) $validated['order_discount_value'])
            : 0.0;

        $storedData = $orderDiscValue > 0
            ? [
                'items' => array_values($validated['cart_data']),
                'order_discount' => [
                    'type' => $orderDiscType,
                    'value' => round($orderDiscValue, 2),
                ],
            ]
            : array_values($validated['cart_data']);

        $heldCart = HeldCart::create([
            'cashier_id' => $request->user()->id,
            'cart_reference' => $validated['cart_reference'],
            'cart_data' => $storedData,
        ]);

        if ($request->wantsJson() && ! $request->header('X-Inertia')) {
            return response()->json([
                'success' => true,
                'held_cart' => $heldCart,
            ]);
        }

        return back()->with('success', 'Cart parked under "' . $validated['cart_reference'] . '".');
    }

    /**
     * Recall a held cart, re-hydrating every item against live product prices and real-time stock.
     */
    public function recallHeldCart(Request $request, HeldCart $heldCart): JsonResponse
    {
        $user = $request->user();
        if ($heldCart->cashier_id !== $user->id && ! $user->isAdmin()) {
            return response()->json([
                'success' => false,
                'error' => 'Unauthorized access to this held cart.',
            ], 403);
        }

        $storedPayload = is_array($heldCart->cart_data) ? $heldCart->cart_data : [];
        $rawItems = isset($storedPayload['items']) && is_array($storedPayload['items'])
            ? $storedPayload['items']
            : $storedPayload;
        $savedOrderDiscount = isset($storedPayload['order_discount']) && is_array($storedPayload['order_discount'])
            ? $storedPayload['order_discount']
            : null;
        $today = now()->toDateString();

        $stockConstraint = function ($q) use ($today) {
            $q->whereIn('status', ['active', 'near_expiry'])
                ->where('quantity_remaining', '>', 0)
                ->where('expiry_date', '>', $today);
        };

        $hydratedItems = [];
        $warnings = [];
        $usedBaseUnitsByProduct = [];

        foreach ($rawItems as $raw) {
            if (! is_array($raw)) {
                continue;
            }

            $productId = isset($raw['product_id'])
                ? (int) $raw['product_id']
                : (isset($raw['product']['id']) ? (int) $raw['product']['id'] : 0);

            $uomId = isset($raw['unit_of_measure_id'])
                ? (int) $raw['unit_of_measure_id']
                : (isset($raw['unit_of_measure']['id']) ? (int) $raw['unit_of_measure']['id'] : 0);

            $requestedQty = max(1, (int) ($raw['quantity'] ?? 1));
            $fallbackName = $raw['product']['brand_name'] ?? 'Item';

            if ($productId <= 0) {
                continue;
            }

            $product = Product::with(['units.unitOfMeasure', 'productCategory', 'location:id,name,is_active'])
                ->withSum(['batches as total_stock_base' => $stockConstraint], 'quantity_remaining')
                ->find($productId);

            if (! $product || ! $product->is_active) {
                $warnings[] = "'{$fallbackName}' is no longer active and was skipped.";
                continue;
            }

            $product->total_stock_base = $product->track_batch_expiry
                ? (int) ($product->total_stock_base ?? 0)
                : max(0, (int) $product->stock_quantity);

            $productUnit = $product->units->firstWhere('unit_of_measure_id', $uomId)
                ?? $product->units->firstWhere('is_base_unit', true)
                ?? $product->units->first();

            if (! $productUnit || ! $productUnit->unitOfMeasure) {
                $warnings[] = "'{$product->brand_name}' has no valid dispensing unit and was skipped.";
                continue;
            }

            $conversionFactor = max(1, (int) $productUnit->conversion_factor);
            $alreadyUsed = $usedBaseUnitsByProduct[$product->id] ?? 0;
            $remainingBaseUnits = max(0, $product->total_stock_base - $alreadyUsed);
            $maxUnitsPossible = intdiv($remainingBaseUnits, $conversionFactor);

            if ($maxUnitsPossible <= 0) {
                $warnings[] = "'{$product->brand_name}' ({$productUnit->unitOfMeasure->name}) is now out of stock and was skipped.";
                continue;
            }

            $finalQty = min($requestedQty, $maxUnitsPossible);
            if ($finalQty < $requestedQty) {
                $warnings[] = "'{$product->brand_name}' quantity adjusted from {$requestedQty} to {$finalQty} due to current stock.";
            }

            $usedBaseUnitsByProduct[$product->id] = $alreadyUsed + ($finalQty * $conversionFactor);

            $catalogPrice = round((float) $productUnit->price, 2);
            $unitPrice = $catalogPrice;

            // Keep a cashier price override that was in place when the cart was held.
            if (isset($raw['price_override']) && is_numeric($raw['price_override'])
                && (float) $raw['price_override'] > 0
                && (int) ($raw['unit_of_measure_id'] ?? 0) === (int) $productUnit->unit_of_measure_id) {
                $unitPrice = round((float) $raw['price_override'], 2);
            }

            $subtotal = round($unitPrice * $finalQty, 2);

            $rawDiscountType = isset($raw['discount_type']) && $raw['discount_type'] === 'fixed'
                ? 'fixed'
                : 'percent';
            $rawDiscountValue = isset($raw['discount_value'])
                ? max(0.0, (float) $raw['discount_value'])
                : 0.0;
            $clampedDiscountValue = $rawDiscountType === 'percent'
                ? min(100.0, $rawDiscountValue)
                : min($subtotal, $rawDiscountValue);

            $hydratedItems[] = [
                'cart_id' => "{$product->id}-{$productUnit->unit_of_measure_id}",
                'product_id' => $product->id,
                'product' => $product,
                'unit_of_measure_id' => $productUnit->unit_of_measure_id,
                'unit_of_measure' => $productUnit->unitOfMeasure,
                'conversion_factor' => $conversionFactor,
                'quantity' => $finalQty,
                'unit_price' => $unitPrice,
                'original_price' => $catalogPrice,
                'price_override' => $unitPrice !== $catalogPrice ? $unitPrice : null,
                'subtotal' => $subtotal,
                'discount_type' => $rawDiscountType,
                'discount_value' => round($clampedDiscountValue, 2),
                'requires_prescription' => (bool) $product->requires_prescription,
                'is_vatable' => (bool) $product->is_vatable,
                'sc_pwd_discountable' => (bool) $product->sc_pwd_discountable,
            ];
        }

        $recalledSubtotal = array_reduce(
            $hydratedItems,
            fn (float $carry, array $row): float => $carry + (float) $row['subtotal'],
            0.0
        );
        $recalledOrderDiscType = isset($savedOrderDiscount['type']) && $savedOrderDiscount['type'] === 'fixed'
            ? 'fixed'
            : 'percent';
        $recalledOrderDiscRaw = isset($savedOrderDiscount['value'])
            ? max(0.0, (float) $savedOrderDiscount['value'])
            : 0.0;
        $recalledOrderDiscValue = $recalledOrderDiscType === 'percent'
            ? min(100.0, $recalledOrderDiscRaw)
            : min(round($recalledSubtotal, 2), $recalledOrderDiscRaw);

        $heldCart->delete();

        return response()->json([
            'success' => true,
            'cart_reference' => $heldCart->cart_reference,
            'items' => $hydratedItems,
            'order_discount' => [
                'type' => $recalledOrderDiscType,
                'value' => round($recalledOrderDiscValue, 2),
            ],
            'warnings' => $warnings,
        ]);
    }

    /**
     * Delete/discard a held cart.
     */
    public function deleteHeldCart(Request $request, HeldCart $heldCart): JsonResponse|RedirectResponse
    {
        $user = $request->user();
        if ($heldCart->cashier_id !== $user->id && ! $user->isAdmin()) {
            abort(403);
        }

        $heldCart->delete();

        if ($request->wantsJson() && ! $request->header('X-Inertia')) {
            return response()->json(['success' => true]);
        }

        return back()->with('success', 'Held cart discarded.');
    }
}
