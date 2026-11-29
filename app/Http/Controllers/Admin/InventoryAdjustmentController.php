<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductUnit;
use App\Models\StockMovement;
use Carbon\Carbon;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class InventoryAdjustmentController extends Controller
{
    /**
     * Display the Grocery/Simple-Stock Adjustment hub & Unified Stock Movement Ledger (Stock Card).
     */
    public function index(Request $request): Response
    {
        $search = trim((string) $request->input('search', ''));
        $productId = $request->input('product_id');
        $movementType = (string) $request->input('movement_type', 'all');
        $trackingMode = (string) $request->input('tracking_mode', 'all');
        $dateFrom = $request->input('date_from');
        $dateTo = $request->input('date_to');

        $today = Carbon::today()->toDateString();

        $query = StockMovement::with([
            'product.baseUnit.unitOfMeasure',
            'batch',
            'unitOfMeasure',
            'user:id,name,email,fname,lname',
        ]);

        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('reference_id', 'like', "%{$search}%")
                    ->orWhere('notes', 'like', "%{$search}%")
                    ->orWhereHas('product', function ($pq) use ($search) {
                        $pq->where('brand_name', 'like', "%{$search}%")
                            ->orWhere('generic_name', 'like', "%{$search}%")
                            ->orWhere('sku', 'like', "%{$search}%");
                    })
                    ->orWhereHas('batch', function ($bq) use ($search) {
                        $bq->where('batch_number', 'like', "%{$search}%");
                    });
            });
        }

        if ($productId) {
            $query->where('product_id', (int) $productId);
        }

        if ($movementType !== '' && $movementType !== 'all') {
            $query->where('movement_type', $movementType);
        }

        if ($trackingMode === 'simple') {
            $query->whereHas('product', fn ($pq) => $pq->where('track_batch_expiry', false));
        } elseif ($trackingMode === 'fefo') {
            $query->whereHas('product', fn ($pq) => $pq->where('track_batch_expiry', true));
        }

        if ($dateFrom) {
            $query->whereDate('created_at', '>=', $dateFrom);
        }

        if ($dateTo) {
            $query->whereDate('created_at', '<=', $dateTo);
        }

        $movements = $query
            ->orderByDesc('id')
            ->limit(250)
            ->get();

        // Products managed via Simple Stock (Groceries & Non-Perishable Supplies)
        $adjustableProducts = Product::active()
            ->where('track_batch_expiry', false)
            ->with(['units.unitOfMeasure', 'baseUnit.unitOfMeasure', 'productCategory'])
            ->orderBy('brand_name', 'asc')
            ->get()
            ->map(function (Product $p) {
                $p->total_stock = max(0, (int) $p->stock_quantity);

                return $p;
            });

        // All products for Stock Card filtering
        $stockConstraint = function ($q) use ($today) {
            $q->whereIn('status', ['active', 'near_expiry'])
                ->where('quantity_remaining', '>', 0)
                ->where('expiry_date', '>', $today);
        };

        $allProducts = Product::with(['baseUnit.unitOfMeasure'])
            ->withSum(['batches as fefo_stock' => $stockConstraint], 'quantity_remaining')
            ->orderBy('brand_name', 'asc')
            ->get(['id', 'brand_name', 'generic_name', 'dosage_strength', 'sku', 'product_type', 'track_batch_expiry', 'stock_quantity', 'reorder_level'])
            ->map(function ($p) {
                $p->total_stock = $p->track_batch_expiry
                    ? (int) ($p->fefo_stock ?? 0)
                    : max(0, (int) $p->stock_quantity);

                return $p;
            });

        // Today KPI metrics
        $stockInToday = (int) StockMovement::whereDate('created_at', $today)
            ->where('quantity_in_base_units', '>', 0)
            ->sum('quantity_in_base_units');

        $adjustOutToday = (int) abs((float) StockMovement::whereDate('created_at', $today)
            ->whereIn('movement_type', ['adjustment_out', 'waste_expired'])
            ->sum('quantity_in_base_units'));

        $salesOutToday = (int) abs((float) StockMovement::whereDate('created_at', $today)
            ->where('movement_type', 'sale')
            ->sum('quantity_in_base_units'));

        $lowSimpleStockCount = Product::active()
            ->where('track_batch_expiry', false)
            ->whereColumn('stock_quantity', '<=', 'reorder_level')
            ->count();

        return Inertia::render('admin/inventory-adjustments/index', [
            'movements' => $movements,
            'adjustableProducts' => $adjustableProducts,
            'allProducts' => $allProducts,
            'metrics' => [
                'stockInToday' => $stockInToday,
                'adjustOutToday' => $adjustOutToday,
                'salesOutToday' => $salesOutToday,
                'lowSimpleStockCount' => $lowSimpleStockCount,
            ],
            'filters' => [
                'search' => $search,
                'product_id' => $productId ? (int) $productId : null,
                'movement_type' => $movementType,
                'tracking_mode' => $trackingMode,
                'date_from' => $dateFrom ?? '',
                'date_to' => $dateTo ?? '',
            ],
        ]);
    }

    /**
     * Record a validated Stock-In, Stock-Out, Write-Off, or Physical Shelf Count for a non-FEFO product.
     */
    public function store(Request $request): RedirectResponse
    {
        $mode = (string) $request->input('transaction_mode', 'purchase_receiving');

        $validated = $request->validate([
            'product_id' => ['required', 'exists:products,id'],
            'transaction_mode' => ['required', 'in:purchase_receiving,adjustment_in,return,adjustment_out,waste_expired,physical_count'],
            'unit_of_measure_id' => ['required', 'exists:units_of_measure,id'],
            'quantity' => ['required', 'integer', $mode === 'physical_count' ? 'min:0' : 'min:1'],
            'reference_note' => ['nullable', 'string', 'max:80'],
            'notes' => ['required', 'string', 'max:500'],
        ]);

        $summaryMsg = '';

        DB::transaction(function () use ($validated, $mode, $request, &$summaryMsg) {
            $product = Product::with('baseUnit.unitOfMeasure')
                ->where('id', $validated['product_id'])
                ->lockForUpdate()
                ->firstOrFail();

            if ($product->track_batch_expiry) {
                throw ValidationException::withMessages([
                    'product_id' => "'{$product->brand_name}' uses FEFO Batch & Expiry tracking. Please manage its lots under Batches & Expiry (FEFO).",
                ]);
            }

            $productUnit = ProductUnit::with('unitOfMeasure')
                ->where('product_id', $product->id)
                ->where('unit_of_measure_id', $validated['unit_of_measure_id'])
                ->first();

            if (! $productUnit) {
                throw ValidationException::withMessages([
                    'unit_of_measure_id' => 'Selected unit of measure is not configured for this item.',
                ]);
            }

            $conversionFactor = max(1, (int) $productUnit->conversion_factor);
            $enteredQty = (int) $validated['quantity'];
            $balanceBefore = max(0, (int) $product->stock_quantity);

            if ($mode === 'physical_count') {
                $targetBase = $enteredQty * $conversionFactor;
                $baseDelta = $targetBase - $balanceBefore;

                if ($baseDelta === 0) {
                    $summaryMsg = "Shelf count for '{$product->brand_name}' already matches current stock ({$balanceBefore}).";

                    return;
                }

                $movementType = $baseDelta > 0 ? 'adjustment_in' : 'adjustment_out';
                $recordedUomId = $product->baseUnit?->unit_of_measure_id ?? $productUnit->unit_of_measure_id;
                $recordedTransactedQty = abs($baseDelta);
            } elseif (in_array($mode, ['purchase_receiving', 'adjustment_in', 'return'], true)) {
                $baseDelta = $enteredQty * $conversionFactor;
                $movementType = $mode;
                $recordedUomId = $productUnit->unit_of_measure_id;
                $recordedTransactedQty = $enteredQty;
            } else {
                // adjustment_out or waste_expired
                $deductBase = $enteredQty * $conversionFactor;
                if ($deductBase > $balanceBefore) {
                    throw ValidationException::withMessages([
                        'quantity' => "Cannot deduct {$deductBase} base units from '{$product->brand_name}' — only {$balanceBefore} available in stock.",
                    ]);
                }

                $baseDelta = -$deductBase;
                $movementType = $mode;
                $recordedUomId = $productUnit->unit_of_measure_id;
                $recordedTransactedQty = $enteredQty;
            }

            $balanceAfter = $balanceBefore + $baseDelta;
            $product->update(['stock_quantity' => $balanceAfter]);

            $prefix = match ($mode) {
                'purchase_receiving' => 'RCV',
                'return' => 'RET',
                'waste_expired' => 'WRT',
                default => 'ADJ',
            };

            $datePart = Carbon::now()->format('Ymd');
            $seq = StockMovement::where('reference_id', 'like', "{$prefix}-{$datePart}-%")->count() + 1;
            $generatedRef = $prefix . '-' . $datePart . '-' . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);

            $customRef = ! empty($validated['reference_note']) ? trim($validated['reference_note']) : null;
            $notesText = trim($validated['notes']);
            if ($customRef) {
                $notesText = "[Ref: {$customRef}] {$notesText}";
            }

            StockMovement::create([
                'product_id' => $product->id,
                'product_batch_id' => null,
                'unit_of_measure_id' => $recordedUomId,
                'movement_type' => $movementType,
                'quantity' => $recordedTransactedQty,
                'quantity_in_base_units' => $baseDelta,
                'balance_before' => $balanceBefore,
                'balance_after' => $balanceAfter,
                'reference_type' => $mode === 'physical_count' ? 'physical_count' : 'inventory_adjustment',
                'reference_id' => $generatedRef,
                'user_id' => $request->user()?->id,
                'notes' => $notesText,
            ]);

            $sign = $baseDelta > 0 ? "+{$baseDelta}" : (string) $baseDelta;
            $summaryMsg = "Recorded {$generatedRef} for '{$product->brand_name}' ({$sign} base units → new balance: {$balanceAfter}).";
        });

        return redirect()->back()->with('success', $summaryMsg);
    }
}
