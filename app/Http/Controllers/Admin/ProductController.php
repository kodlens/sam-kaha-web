<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\ProductUnit;
use App\Models\StockMovement;
use App\Models\UnitOfMeasure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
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
        $search = $request->input('search');
        $productType = $request->input('product_type');
        $classification = $request->input('classification');
        $category = $request->input('category');
        $vatStatus = $request->input('vat_status');
        $status = $request->input('status');

        $today = now()->toDateString();

        $query = Product::with(['units.unitOfMeasure', 'baseUnit.unitOfMeasure', 'productCategory'])
            ->withSum([
                'batches as fefo_stock' => function ($q) use ($today) {
                    $q->whereIn('status', ['active', 'near_expiry'])
                        ->where('quantity_remaining', '>', 0)
                        ->where('expiry_date', '>', $today);
                },
            ], 'quantity_remaining');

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

        $products = $query->orderBy('brand_name', 'asc')->get()->map(function ($product) {
            $product->total_stock = $product->track_batch_expiry
                ? (int) ($product->fefo_stock ?? 0)
                : max(0, (int) $product->stock_quantity);

            return $product;
        });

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
            'products' => $products,
            'categories' => $categories,
            'managedCategories' => $managedCategories,
            'unitsOfMeasure' => $unitsOfMeasure,
            'filters' => [
                'search' => $search ?? '',
                'product_type' => $productType ?? '',
                'classification' => $classification ?? '',
                'category' => $category ?? '',
                'vat_status' => $vatStatus ?? '',
                'status' => $status ?? '',
            ],
        ]);
    }

    /**
     * Store a newly created product (medicine or grocery).
     */
    public function store(Request $request): RedirectResponse
    {
        $productType = $request->input('product_type', 'medicine');

        $validated = $request->validate([
            'product_type' => ['required', 'in:medicine,grocery,medical_supply'],
            'brand_name' => ['required', 'string', 'max:150'],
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
            'sku' => ['required', 'string', 'max:50', 'unique:products,sku'],
            'barcode' => ['nullable', 'string', 'max:50'],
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

        DB::transaction(function () use ($validated, $request, $productType) {
            $isMedicine = $productType === 'medicine';
            $isSupply = $productType === 'medical_supply';

            // Groceries default to non-SC discountable unless explicitly flagged
            $scDiscountable = $isMedicine || $isSupply
                ? $request->boolean('sc_pwd_discountable', true)
                : $request->boolean('sc_pwd_discountable', false);

            $trackBatchExpiry = $request->has('track_batch_expiry')
                ? $request->boolean('track_batch_expiry')
                : $isMedicine;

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
                'sku' => strtoupper($validated['sku']),
                'barcode' => $validated['barcode'] ?? null,
                'classification' => $validated['classification'],
                'requires_prescription' => $isMedicine && ($validated['classification'] !== 'otc' || $request->boolean('requires_prescription')),
                'is_vatable' => $request->boolean('is_vatable', true),
                'sc_pwd_discountable' => $scDiscountable,
                'track_batch_expiry' => $trackBatchExpiry,
                'stock_quantity' => 0,
                'reorder_level' => $validated['reorder_level'],
                'storage_conditions' => $validated['storage_conditions'] ?? null,
                'description' => $validated['description'] ?? null,
                'is_active' => $request->boolean('is_active', true),
            ]);

            foreach ($validated['units'] as $unitData) {
                ProductUnit::create([
                    'product_id' => $product->id,
                    'unit_of_measure_id' => $unitData['unit_of_measure_id'],
                    'conversion_factor' => $unitData['conversion_factor'],
                    'price' => $unitData['price'],
                    'cost' => $unitData['cost'] ?? null,
                    'is_base_unit' => $unitData['is_base_unit'] ?? false,
                ]);
            }
        });

        $typeLabel = ucfirst(str_replace('_', ' ', $validated['product_type']));

        return redirect()->back()->with('success', "{$typeLabel} '{$validated['brand_name']}' created successfully.");
    }

    /**
     * Update the specified product.
     */
    public function update(Request $request, Product $product): RedirectResponse
    {
        $productType = $request->input('product_type', $product->product_type);

        $validated = $request->validate([
            'product_type' => ['required', 'in:medicine,grocery,medical_supply'],
            'brand_name' => ['required', 'string', 'max:150'],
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
            'sku' => ['required', 'string', 'max:50', Rule::unique('products', 'sku')->ignore($product->id)],
            'barcode' => ['nullable', 'string', 'max:50'],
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
