<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Location;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\ProductUnit;
use App\Models\StockMovement;
use App\Models\UnitOfMeasure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class ProductController extends Controller
{
    /**
     * Display a listing of medicine and grocery products.
     */
    public function index(Request $request): Response
    {
        // Products themselves are loaded asynchronously from list(); only light lookups here.
        $managedCategories = Category::orderBy('sort_order', 'asc')
            ->orderBy('name', 'asc')
            ->get();

        $categories = $managedCategories->pluck('name')
            ->merge(
                Product::select('category')
                    ->whereNotNull('category')
                    ->where('category', '!=', '')
                    ->distinct()
                    ->pluck('category')
            )
            ->unique()
            ->values();

        $unitsOfMeasure = UnitOfMeasure::active()->orderBy('name', 'asc')->get();

        return Inertia::render('admin/products/index', [
            'categories' => $categories,
            'managedCategories' => $managedCategories,
            'locations' => Location::orderBy('sort_order')->orderBy('name')->get(['id', 'name', 'is_active']),
            'unitsOfMeasure' => $unitsOfMeasure,
            'filters' => [
                'search' => (string) $request->input('search', ''),
                'product_type' => (string) $request->input('product_type', ''),
                'classification' => (string) $request->input('classification', ''),
                'category' => (string) $request->input('category', ''),
                'vat_status' => (string) $request->input('vat_status', ''),
                'status' => (string) $request->input('status', ''),
            ],
        ]);
    }

    /**
     * One page of the product masterlist (JSON), plus per-department counts for the tabs.
     */
    public function list(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:150'],
            'product_type' => ['nullable', 'in:medicine,grocery,medical_supply'],
            'classification' => ['nullable', 'string', 'max:50'],
            'category' => ['nullable', 'string', 'max:150'],
            'vat_status' => ['nullable', 'string', 'max:20'],
            'status' => ['nullable', 'string', 'max:20'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:10', 'max:100'],
        ]);

        $today = now()->toDateString();

        $products = $this->filteredProductQuery($validated)
            ->with(['units.unitOfMeasure', 'baseUnit.unitOfMeasure', 'productCategory', 'location:id,name'])
            ->withSum([
                'batches as fefo_stock' => function ($q) use ($today) {
                    $q->whereIn('status', ['active', 'near_expiry'])
                        ->where('quantity_remaining', '>', 0)
                        ->where('expiry_date', '>', $today);
                },
            ], 'quantity_remaining')
            ->orderBy('brand_name', 'asc')
            ->orderBy('id', 'asc')
            ->paginate((int) ($validated['per_page'] ?? 20));

        $products->getCollection()->transform(function ($product) {
            $product->total_stock = $product->track_batch_expiry
                ? (int) ($product->fefo_stock ?? 0)
                : max(0, (int) $product->stock_quantity);

            return $product;
        });

        // Tab counts: every filter except the department tab itself.
        $byType = $this->filteredProductQuery($validated, applyType: false)
            ->selectRaw('product_type, COUNT(*) as aggregate')
            ->groupBy('product_type')
            ->pluck('aggregate', 'product_type');

        return response()->json([
            'data' => $products->items(),
            'current_page' => $products->currentPage(),
            'per_page' => $products->perPage(),
            'total' => $products->total(),
            'last_page' => $products->lastPage(),
            'type_counts' => [
                'all' => (int) $byType->sum(),
                'medicine' => (int) ($byType['medicine'] ?? 0),
                'grocery' => (int) ($byType['grocery'] ?? 0),
                'medical_supply' => (int) ($byType['medical_supply'] ?? 0),
            ],
        ]);
    }

    /**
     * Product query with the masterlist filters applied.
     *
     * @param  array<string, mixed>  $filters
     */
    private function filteredProductQuery(array $filters, bool $applyType = true): Builder
    {
        $search = $filters['search'] ?? null;
        $productType = $applyType ? ($filters['product_type'] ?? null) : null;
        $classification = $filters['classification'] ?? null;
        $category = $filters['category'] ?? null;
        $vatStatus = $filters['vat_status'] ?? null;
        $status = $filters['status'] ?? null;

        $query = Product::query();

        if ($search) {
            $query->where(function ($q) use ($search) {
                $q->where('brand_name', 'like', "%{$search}%")
                    ->orWhere('generic_name', 'like', "%{$search}%")
                    ->orWhere('sku', 'like', "%{$search}%")
                    ->orWhere('barcode', 'like', "%{$search}%")
                    ->orWhere('dosage_strength', 'like', "%{$search}%");
            });
        }

        if ($productType) {
            $query->where('product_type', $productType);
        }

        if ($classification) {
            $query->where('classification', $classification);
        }

        if ($category) {
            $query->where(function ($q) use ($category) {
                $q->where('category', $category)
                    ->orWhereHas('productCategory', fn ($cq) => $cq->where('name', $category));
            });
        }

        if ($vatStatus !== null && $vatStatus !== '') {
            $query->where('is_vatable', $vatStatus === 'vatable' || $vatStatus === '1' || $vatStatus === true);
        }

        if ($status !== null && $status !== '') {
            $query->where('is_active', $status === 'active' || $status === '1' || $status === true);
        }

        return $query;
    }

    /**
     * Store a newly created product (medicine or grocery).
     */
    /**
     * Validation rule that blocks duplicate products.
     *
     * A product is a duplicate when brand name, generic name, strength and dosage form
     * all match an existing product (case-insensitive, extra spaces ignored). This still
     * allows legitimate variants such as "Biogesic 500mg" vs "Biogesic 250mg".
     */
    private function uniqueProductNameRule(Request $request, ?int $ignoreId = null): \Closure
    {
        return function (string $attribute, mixed $value, \Closure $fail) use ($request, $ignoreId): void {
            $normalize = fn (mixed $v): string => mb_strtolower(preg_replace('/\s+/', ' ', trim((string) $v)) ?? '');

            $fields = [
                'brand_name' => $normalize($value),
                'generic_name' => $normalize($request->input('generic_name')),
                'dosage_strength' => $normalize($request->input('dosage_strength')),
                'dosage_form' => $normalize($request->input('dosage_form')),
            ];

            if ($fields['brand_name'] === '') {
                return;
            }

            $query = Product::query();
            foreach ($fields as $column => $needle) {
                // Treat NULL and empty string as the same "blank" value.
                $query->whereRaw("LOWER(TRIM(COALESCE({$column}, ''))) = ?", [$needle]);
            }
            if ($ignoreId !== null) {
                $query->where('id', '!=', $ignoreId);
            }

            // Compare again in PHP so repeated inner spaces are also ignored.
            $existing = $query->get(['id', 'sku', 'brand_name', 'generic_name', 'dosage_strength', 'dosage_form', 'is_active'])
                ->first(fn (Product $p): bool => $normalize($p->brand_name) === $fields['brand_name']
                    && $normalize($p->generic_name) === $fields['generic_name']
                    && $normalize($p->dosage_strength) === $fields['dosage_strength']
                    && $normalize($p->dosage_form) === $fields['dosage_form']);

            if ($existing) {
                $label = trim(implode(' ', array_filter([
                    $existing->brand_name,
                    $existing->generic_name ? "({$existing->generic_name})" : null,
                    $existing->dosage_strength,
                    $existing->dosage_form,
                ])));
                $status = $existing->is_active ? '' : ' (currently inactive)';

                $fail("This product already exists: {$label} — SKU {$existing->sku}{$status}.");
            }
        };
    }

    /**
     * Validation rule that blocks a barcode already used by another product.
     * Blank barcodes are allowed (the 'nullable' rule skips this check for them).
     */
    private function uniqueBarcodeRule(?int $ignoreId = null): \Closure
    {
        return function (string $attribute, mixed $value, \Closure $fail) use ($ignoreId): void {
            $barcode = trim((string) $value);
            if ($barcode === '') {
                return;
            }

            $existing = Product::query()
                ->whereRaw('TRIM(barcode) = ?', [$barcode])
                ->when($ignoreId !== null, fn ($q) => $q->where('id', '!=', $ignoreId))
                ->first(['id', 'sku', 'brand_name', 'dosage_strength', 'is_active']);

            if ($existing) {
                $label = trim("{$existing->brand_name} {$existing->dosage_strength}");
                $status = $existing->is_active ? '' : ' (currently inactive)';

                $fail("Barcode {$barcode} is already used by {$label} — SKU {$existing->sku}{$status}.");
            }
        };
    }

    public function store(Request $request): RedirectResponse
    {
        $productType = (string) $request->input('product_type', 'medicine');
        $isMedicine = $productType === 'medicine';
        $trackBatchExpiry = $request->has('track_batch_expiry')
            ? $request->boolean('track_batch_expiry')
            : $isMedicine;
        $initialStock = max(0, (int) $request->input('initial_stock', 0));

        $validated = $request->validate([
            'product_type' => ['required', 'in:medicine,grocery,medical_supply'],
            'brand_name' => ['required', 'string', 'max:150', $this->uniqueProductNameRule($request)],
            'generic_name' => [
                Rule::requiredIf($isMedicine),
                'nullable',
                'string',
                'max:200',
            ],
            'dosage_strength' => ['nullable', 'string', 'max:100'],
            'dosage_form' => ['nullable', 'string', 'max:100'],
            'category_id' => ['nullable', 'exists:categories,id'],
            'category' => ['nullable', 'string', 'max:100'],
            'location_id' => ['nullable', 'exists:locations,id'],
            'sku' => ['required', 'string', 'max:50', 'unique:products,sku'],
            'barcode' => ['nullable', 'string', 'max:50', $this->uniqueBarcodeRule()],
            'classification' => ['required', 'in:otc,prescription,dangerous_drug,general'],
            'requires_prescription' => ['boolean'],
            'is_vatable' => ['boolean'],
            'sc_pwd_discountable' => ['boolean'],
            'track_batch_expiry' => ['boolean'],
            'reorder_level' => ['required', 'integer', 'min:0'],
            'storage_conditions' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['boolean'],
            'units' => ['required', 'array', 'min:1'],
            'units.*.unit_of_measure_id' => ['required', 'exists:units_of_measure,id'],
            'units.*.conversion_factor' => ['required', 'integer', 'min:1'],
            'units.*.price' => ['required', 'numeric', 'min:0'],
            'units.*.cost' => ['nullable', 'numeric', 'min:0'],
            'units.*.is_base_unit' => ['boolean'],
            'initial_stock' => ['nullable', 'integer', 'min:0'],
            'initial_batch_number' => ['nullable', 'string', 'max:100'],
            'initial_expiry_date' => [
                Rule::requiredIf(fn (): bool => $trackBatchExpiry && $initialStock > 0),
                'nullable',
                'date',
                'after:today',
            ],
            'initial_supplier_name' => ['nullable', 'string', 'max:150'],
        ], [
            'initial_expiry_date.required' => 'Expiry date is required when adding initial stock for a FEFO batch-tracked item.',
            'initial_expiry_date.after' => 'Expiry date for initial stock must be a future date.',
        ]);

        DB::transaction(function () use ($validated, $request, $productType, $isMedicine, $trackBatchExpiry, $initialStock) {
            $isSupply = $productType === 'medical_supply';

            // Groceries default to non-SC discountable unless explicitly flagged
            $scDiscountable = $isMedicine || $isSupply
                ? $request->boolean('sc_pwd_discountable', true)
                : $request->boolean('sc_pwd_discountable', false);

            [$resolvedCategoryId, $resolvedCategoryName] = $this->resolveCategory(
                $validated['category_id'] ?? null,
                $validated['category'] ?? null
            );

            $product = Product::create([
                'product_type' => $validated['product_type'],
                'brand_name' => $validated['brand_name'],
                'generic_name' => $validated['generic_name'] ?? null,
                'dosage_strength' => $validated['dosage_strength'] ?? null,
                'dosage_form' => $validated['dosage_form'] ?? null,
                'category_id' => $resolvedCategoryId,
                'category' => $resolvedCategoryName,
                'location_id' => $validated['location_id'] ?? null,
                'sku' => strtoupper($validated['sku']),
                'barcode' => $validated['barcode'] ?? null,
                'classification' => $validated['classification'],
                'requires_prescription' => $isMedicine && ($validated['classification'] !== 'otc' || $request->boolean('requires_prescription')),
                'is_vatable' => $request->boolean('is_vatable', true),
                'sc_pwd_discountable' => $scDiscountable,
                'track_batch_expiry' => $trackBatchExpiry,
                'stock_quantity' => (! $trackBatchExpiry && $initialStock > 0) ? $initialStock : 0,
                'reorder_level' => $validated['reorder_level'],
                'storage_conditions' => $validated['storage_conditions'] ?? null,
                'description' => $validated['description'] ?? null,
                'is_active' => $request->boolean('is_active', true),
            ]);

            $hasExplicitBase = collect($validated['units'])->contains(fn (array $u): bool => ! empty($u['is_base_unit']));
            /** @var ProductUnit|null $baseProductUnit */
            $baseProductUnit = null;

            foreach ($validated['units'] as $idx => $unitData) {
                $isBase = $hasExplicitBase ? (bool) ($unitData['is_base_unit'] ?? false) : $idx === 0;

                $createdUnit = ProductUnit::create([
                    'product_id' => $product->id,
                    'unit_of_measure_id' => $unitData['unit_of_measure_id'],
                    'conversion_factor' => $isBase ? 1 : $unitData['conversion_factor'],
                    'price' => $unitData['price'],
                    'cost' => $unitData['cost'] ?? null,
                    'is_base_unit' => $isBase,
                ]);

                if ($isBase || $baseProductUnit === null) {
                    $baseProductUnit = $createdUnit;
                }
            }

            if ($initialStock > 0) {
                $baseUomId = $baseProductUnit?->unit_of_measure_id;
                $baseUnitCost = $baseProductUnit?->cost !== null ? (float) $baseProductUnit->cost : 0.0;
                $datePart = now()->format('Ymd');
                $seq = StockMovement::where('reference_id', 'like', "RCV-{$datePart}-%")->count() + 1;
                $refId = 'RCV-'.$datePart.'-'.str_pad((string) $seq, 4, '0', STR_PAD_LEFT);

                if ($trackBatchExpiry) {
                    $batchNumber = strtoupper(trim((string) ($validated['initial_batch_number'] ?? '')));
                    if ($batchNumber === '') {
                        $batchNumber = 'INIT-'.$datePart;
                    }

                    $expiryDateStr = (string) $validated['initial_expiry_date'];
                    $daysUntil = Carbon::now()->diffInDays(Carbon::parse($expiryDateStr), false);
                    $batchStatus = $daysUntil <= 90 ? 'near_expiry' : 'active';
                    $supplierName = ! empty($validated['initial_supplier_name'])
                        ? trim((string) $validated['initial_supplier_name'])
                        : null;

                    $batch = ProductBatch::create([
                        'product_id' => $product->id,
                        'batch_number' => $batchNumber,
                        'expiry_date' => $expiryDateStr,
                        'manufacturing_date' => null,
                        'received_date' => now()->toDateString(),
                        'quantity_received' => $initialStock,
                        'quantity_remaining' => $initialStock,
                        'unit_cost' => $baseUnitCost,
                        'supplier_name' => $supplierName,
                        'supplier_invoice_no' => null,
                        'status' => $batchStatus,
                        'notes' => 'Initial opening stock batch recorded on product creation',
                    ]);

                    StockMovement::create([
                        'product_id' => $product->id,
                        'product_batch_id' => $batch->id,
                        'unit_of_measure_id' => $baseUomId,
                        'movement_type' => 'purchase_receiving',
                        'quantity' => $initialStock,
                        'quantity_in_base_units' => $initialStock,
                        'balance_before' => 0,
                        'balance_after' => $initialStock,
                        'reference_type' => 'batch_receive',
                        'reference_id' => $refId,
                        'user_id' => $request->user()?->id,
                        'notes' => "Initial opening stock (Batch {$batch->batch_number}) recorded on product creation",
                    ]);
                } else {
                    StockMovement::create([
                        'product_id' => $product->id,
                        'product_batch_id' => null,
                        'unit_of_measure_id' => $baseUomId,
                        'movement_type' => 'purchase_receiving',
                        'quantity' => $initialStock,
                        'quantity_in_base_units' => $initialStock,
                        'balance_before' => 0,
                        'balance_after' => $initialStock,
                        'reference_type' => 'inventory_adjustment',
                        'reference_id' => $refId,
                        'user_id' => $request->user()?->id,
                        'notes' => 'Initial opening stock recorded on product creation',
                    ]);
                }
            }
        });

        $typeLabel = ucfirst(str_replace('_', ' ', $validated['product_type']));
        $stockNote = $initialStock > 0 ? " with {$initialStock} initial stock units" : '';

        return redirect()->back()->with('success', "{$typeLabel} '{$validated['brand_name']}' created{$stockNote} successfully.");
    }

    /**
     * Update the specified product.
     */
    public function update(Request $request, Product $product): RedirectResponse
    {
        $productType = $request->input('product_type', $product->product_type);

        $validated = $request->validate([
            'product_type' => ['required', 'in:medicine,grocery,medical_supply'],
            'brand_name' => ['required', 'string', 'max:150', $this->uniqueProductNameRule($request, $product->id)],
            'generic_name' => [
                Rule::requiredIf($productType === 'medicine'),
                'nullable',
                'string',
                'max:200',
            ],
            'dosage_strength' => ['nullable', 'string', 'max:100'],
            'dosage_form' => ['nullable', 'string', 'max:100'],
            'category_id' => ['nullable', 'exists:categories,id'],
            'category' => ['nullable', 'string', 'max:100'],
            'location_id' => ['nullable', 'exists:locations,id'],
            'sku' => ['required', 'string', 'max:50', Rule::unique('products', 'sku')->ignore($product->id)],
            'barcode' => ['nullable', 'string', 'max:50', $this->uniqueBarcodeRule($product->id)],
            'classification' => ['required', 'in:otc,prescription,dangerous_drug,general'],
            'requires_prescription' => ['boolean'],
            'is_vatable' => ['boolean'],
            'sc_pwd_discountable' => ['boolean'],
            'track_batch_expiry' => ['boolean'],
            'reorder_level' => ['required', 'integer', 'min:0'],
            'storage_conditions' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['boolean'],
            'units' => ['required', 'array', 'min:1'],
            'units.*.unit_of_measure_id' => ['required', 'exists:units_of_measure,id'],
            'units.*.conversion_factor' => ['required', 'integer', 'min:1'],
            'units.*.price' => ['required', 'numeric', 'min:0'],
            'units.*.cost' => ['nullable', 'numeric', 'min:0'],
            'units.*.is_base_unit' => ['boolean'],
        ]);

        DB::transaction(function () use ($product, $validated, $request, $productType) {
            $isMedicine = $productType === 'medicine';
            $isSupply = $productType === 'medical_supply';

            $scDiscountable = $isMedicine || $isSupply
                ? $request->boolean('sc_pwd_discountable', true)
                : $request->boolean('sc_pwd_discountable', false);

            $trackBatchExpiry = $request->has('track_batch_expiry')
                ? $request->boolean('track_batch_expiry')
                : (bool) $product->track_batch_expiry;

            $nextStockQuantity = (int) $product->stock_quantity;
            if ($product->track_batch_expiry && ! $trackBatchExpiry && $nextStockQuantity === 0) {
                $nextStockQuantity = (int) $product->batches()
                    ->whereIn('status', ['active', 'near_expiry'])
                    ->where('quantity_remaining', '>', 0)
                    ->whereDate('expiry_date', '>', now()->toDateString())
                    ->sum('quantity_remaining');
            }

            [$resolvedCategoryId, $resolvedCategoryName] = $this->resolveCategory(
                $validated['category_id'] ?? null,
                $validated['category'] ?? null
            );

            $product->update([
                'product_type' => $validated['product_type'],
                'brand_name' => $validated['brand_name'],
                'generic_name' => $validated['generic_name'] ?? null,
                'dosage_strength' => $validated['dosage_strength'] ?? null,
                'dosage_form' => $validated['dosage_form'] ?? null,
                'category_id' => $resolvedCategoryId,
                'category' => $resolvedCategoryName,
                'location_id' => $validated['location_id'] ?? null,
                'sku' => strtoupper($validated['sku']),
                'barcode' => $validated['barcode'] ?? null,
                'classification' => $validated['classification'],
                'requires_prescription' => $isMedicine && ($validated['classification'] !== 'otc' || $request->boolean('requires_prescription')),
                'is_vatable' => $request->boolean('is_vatable', true),
                'sc_pwd_discountable' => $scDiscountable,
                'track_batch_expiry' => $trackBatchExpiry,
                'stock_quantity' => $nextStockQuantity,
                'reorder_level' => $validated['reorder_level'],
                'storage_conditions' => $validated['storage_conditions'] ?? null,
                'description' => $validated['description'] ?? null,
                'is_active' => $request->boolean('is_active', true),
            ]);

            $submittedUomIds = collect($validated['units'])->pluck('unit_of_measure_id')->toArray();
            $product->units()->whereNotIn('unit_of_measure_id', $submittedUomIds)->delete();

            foreach ($validated['units'] as $unitData) {
                ProductUnit::updateOrCreate(
                    [
                        'product_id' => $product->id,
                        'unit_of_measure_id' => $unitData['unit_of_measure_id'],
                    ],
                    [
                        'conversion_factor' => $unitData['conversion_factor'],
                        'price' => $unitData['price'],
                        'cost' => $unitData['cost'] ?? null,
                        'is_base_unit' => $unitData['is_base_unit'] ?? false,
                    ]
                );
            }
        });

        return redirect()->back()->with('success', "Item '{$validated['brand_name']}' updated successfully.");
    }

    /**
     * Toggle active/inactive status.
     */
    public function toggleStatus(Product $product): RedirectResponse
    {
        $product->update([
            'is_active' => ! $product->is_active,
        ]);

        $statusStr = $product->is_active ? 'activated' : 'deactivated';

        return redirect()->back()->with('success', "Item '{$product->brand_name}' has been {$statusStr}.");
    }

    /**
     * Remove the specified product.
     */
    public function destroy(Product $product): RedirectResponse
    {
        $name = $product->brand_name;
        $product->delete();

        return redirect()->back()->with('success', "Item '{$name}' deleted successfully.");
    }

    /**
     * Quick adjust stock quantity directly from Product Masterlist (Simple-Stock items only).
     */
    public function quickUpdateStock(Request $request, Product $product): RedirectResponse
    {
        if ($product->track_batch_expiry) {
            return redirect()->back()->with(
                'error',
                "'{$product->brand_name}' uses FEFO Batch & Expiry tracking. Please receive or adjust its lots in Batches & Expiry (FEFO)."
            );
        }

        $validated = $request->validate([
            'new_quantity' => ['required', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);

        $newStock = (int) $validated['new_quantity'];
        $notes = ! empty($validated['notes']) ? trim($validated['notes']) : 'Physical count update via Product Masterlist';

        DB::transaction(function () use ($product, $newStock, $notes, $request) {
            $locked = Product::with('baseUnit')->where('id', $product->id)->lockForUpdate()->firstOrFail();
            $currentStock = max(0, (int) $locked->stock_quantity);

            if ($newStock === $currentStock) {
                return;
            }

            $delta = $newStock - $currentStock;
            $locked->update(['stock_quantity' => $newStock]);

            $datePart = now()->format('Ymd');
            $seq = StockMovement::where('reference_id', 'like', "ADJ-{$datePart}-%")->count() + 1;
            $refId = 'ADJ-' . $datePart . '-' . str_pad((string) $seq, 4, '0', STR_PAD_LEFT);

            StockMovement::create([
                'product_id' => $locked->id,
                'product_batch_id' => null,
                'unit_of_measure_id' => $locked->baseUnit?->unit_of_measure_id,
                'movement_type' => $delta > 0 ? 'adjustment_in' : 'adjustment_out',
                'quantity' => abs($delta),
                'quantity_in_base_units' => $delta,
                'balance_before' => $currentStock,
                'balance_after' => $newStock,
                'reference_type' => 'physical_count',
                'reference_id' => $refId,
                'user_id' => $request->user()?->id,
                'notes' => $notes,
            ]);
        });

        return redirect()->back()->with('success', "Stock for '{$product->brand_name}' updated to {$newStock} units.");
    }

    /**
     * Resolve category_id and category name so both stay synchronized.
     *
     * @return array{0: int|null, 1: string|null}
     */
    private function resolveCategory(?int $categoryId, ?string $categoryName): array
    {
        if ($categoryId) {
            $found = Category::find($categoryId);
            if ($found) {
                return [$found->id, $found->name];
            }
        }

        if ($categoryName !== null && trim($categoryName) !== '') {
            $trimmed = trim($categoryName);
            $found = Category::where('name', $trimmed)->first();
            if ($found) {
                return [$found->id, $found->name];
            }

            return [null, $trimmed];
        }

        return [null, null];
    }
}
