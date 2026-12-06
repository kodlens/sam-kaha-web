<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\BusinessSetting;
use App\Models\Category;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\StockMovement;
use Carbon\Carbon;
use Dompdf\Dompdf;
use Dompdf\Options;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

class InventoryReportController extends Controller
{
    /**
     * Display the dedicated Admin Inventory Valuation, Reorder & Expiry Report.
     */
    public function index(Request $request): Response
    {
        $reportData = $this->buildInventoryReportData($request);

        return Inertia::render('admin/inventory-reports/index', $reportData);
    }

    /**
     * Generate an A4 PDF for the Inventory Report (inline print preview or download).
     */
    public function exportPdf(Request $request): HttpResponse
    {
        $reportData = $this->buildInventoryReportData($request);
        $business = BusinessSetting::currentData();
        $businessName = $business['business_name'];
        $isDownload = $request->boolean('download', false);

        $html = view('reports.inventory-report-pdf', array_merge($reportData, [
            'business' => $business,
            'preparedBy' => $request->user()?->name ?? 'Authorized Administrator',
        ]))->render();

        $options = new Options;
        $options->set('defaultFont', 'DejaVu Sans');
        $options->set('isRemoteEnabled', false);
        $options->set('isHtml5ParserEnabled', true);

        $dompdf = new Dompdf($options);
        $dompdf->loadHtml($html, 'UTF-8');
        $dompdf->setPaper('A4', 'portrait');
        $dompdf->render();

        $canvas = $dompdf->getCanvas();
        $font = $dompdf->getFontMetrics()->getFont('DejaVu Sans', 'normal');
        $canvas->page_text(
            28,
            815,
            "{$businessName} — Inventory Valuation & Stock Report • Powered by SamPOS",
            $font,
            7.5,
            [0.39, 0.45, 0.55]
        );
        $canvas->page_text(
            495,
            815,
            'Page {PAGE_NUM} of {PAGE_COUNT}',
            $font,
            7.5,
            [0.39, 0.45, 0.55]
        );

        $slug = Str::slug($businessName) ?: 'sampos';
        $dateStamp = Carbon::now()->format('Y-m-d');
        $filename = "{$slug}-inventory-report_{$dateStamp}.pdf";
        $disposition = $isDownload ? 'attachment' : 'inline';

        return response($dompdf->output(), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => "{$disposition}; filename=\"{$filename}\"",
        ]);
    }

    /**
     * Shared inventory aggregation engine for Web UI and A4 PDF output.
     *
     * @return array<string, mixed>
     */
    private function buildInventoryReportData(Request $request): array
    {
        $today = Carbon::today();
        $todayStr = $today->toDateString();

        $department = (string) $request->input('department', 'all');
        if (! in_array($department, ['all', 'medicine', 'grocery', 'medical_supply'], true)) {
            $department = 'all';
        }

        $trackingMode = (string) $request->input('tracking_mode', 'all');
        if (! in_array($trackingMode, ['all', 'fefo', 'simple'], true)) {
            $trackingMode = 'all';
        }

        $stockStatus = (string) $request->input('stock_status', 'all');
        if (! in_array($stockStatus, ['all', 'in_stock', 'low_stock', 'out_of_stock'], true)) {
            $stockStatus = 'all';
        }

        $expiryWindow = (int) $request->input('expiry_window', 90);
        if (! in_array($expiryWindow, [30, 60, 90, 180], true)) {
            $expiryWindow = 90;
        }

        $category = trim((string) $request->input('category', 'all'));
        $search = trim((string) $request->input('search', ''));

        $rawFrom = $request->input('date_from', $today->copy()->subDays(29)->toDateString());
        $rawTo = $request->input('date_to', $todayStr);

        try {
            $dateFrom = Carbon::parse($rawFrom)->startOfDay();
        } catch (\Throwable) {
            $dateFrom = $today->copy()->subDays(29)->startOfDay();
        }

        try {
            $dateTo = Carbon::parse($rawTo)->endOfDay();
        } catch (\Throwable) {
            $dateTo = $today->copy()->endOfDay();
        }

        if ($dateFrom->gt($dateTo)) {
            [$dateFrom, $dateTo] = [$dateTo->copy()->startOfDay(), $dateFrom->copy()->endOfDay()];
        }

        // 1. Load active products with base unit, units, category, and active batches
        $productsQuery = Product::query()
            ->where('is_active', true)
            ->with([
                'baseUnit.unitOfMeasure',
                'units.unitOfMeasure',
                'productCategory:id,name,department',
                'batches' => function ($q) use ($todayStr) {
                    $q->whereIn('status', ['active', 'near_expiry'])
                        ->where('quantity_remaining', '>', 0)
                        ->where('expiry_date', '>', $todayStr)
                        ->orderBy('expiry_date', 'asc');
                },
            ])
            ->orderBy('brand_name', 'asc');

        if ($department !== 'all') {
            $productsQuery->where('product_type', $department);
        }

        if ($trackingMode === 'fefo') {
            $productsQuery->where('track_batch_expiry', true);
        } elseif ($trackingMode === 'simple') {
            $productsQuery->where('track_batch_expiry', false);
        }

        if ($category !== '' && $category !== 'all') {
            $productsQuery->where(function ($q) use ($category) {
                $q->where('category', $category)
                    ->orWhereHas('productCategory', fn ($cq) => $cq->where('name', $category));
            });
        }

        if ($search !== '') {
            $productsQuery->where(function ($q) use ($search) {
                $q->where('brand_name', 'like', "%{$search}%")
                    ->orWhere('generic_name', 'like', "%{$search}%")
                    ->orWhere('sku', 'like', "%{$search}%")
                    ->orWhere('barcode', 'like', "%{$search}%")
                    ->orWhere('category', 'like', "%{$search}%");
            });
        }

        $products = $productsQuery->get();

        $departmentMap = [
            'medicine' => [
                'department' => 'medicine',
                'label' => 'Pharmacy / Medicines',
                'sku_count' => 0,
                'units_on_hand' => 0,
                'cost_value' => 0.0,
                'retail_value' => 0.0,
                'potential_profit' => 0.0,
                'low_stock_count' => 0,
                'out_of_stock_count' => 0,
            ],
            'grocery' => [
                'department' => 'grocery',
                'label' => 'Grocery & Convenience',
                'sku_count' => 0,
                'units_on_hand' => 0,
                'cost_value' => 0.0,
                'retail_value' => 0.0,
                'potential_profit' => 0.0,
                'low_stock_count' => 0,
                'out_of_stock_count' => 0,
            ],
            'medical_supply' => [
                'department' => 'medical_supply',
                'label' => 'Medical Supplies',
                'sku_count' => 0,
                'units_on_hand' => 0,
                'cost_value' => 0.0,
                'retail_value' => 0.0,
                'potential_profit' => 0.0,
                'low_stock_count' => 0,
                'out_of_stock_count' => 0,
            ],
        ];

        $inventoryItems = [];
        $lowStockItems = [];
        $matchedProductIds = [];

        $totalUnitsOnHand = 0;
        $totalCostValue = 0.0;
        $totalRetailValue = 0.0;
        $lowStockCount = 0;
        $outOfStockCount = 0;
        $fefoSkuCount = 0;
        $simpleSkuCount = 0;

        foreach ($products as $product) {
            $baseUnit = $product->baseUnit ?? $product->units->first();
            $baseUomLabel = $baseUnit?->unitOfMeasure?->short_code
                ?: ($baseUnit?->unitOfMeasure?->name ?: 'unit');
            $baseUnitCost = (float) ($baseUnit?->cost ?? 0);
            $baseSellingPrice = (float) ($baseUnit?->price ?? 0);

            if ($product->track_batch_expiry) {
                $stockQty = 0;
                $costValue = 0.0;
                foreach ($product->batches as $batch) {
                    $rem = (int) $batch->quantity_remaining;
                    $unitCost = (float) ($batch->unit_cost ?? 0);
                    if ($unitCost <= 0) {
                        $unitCost = $baseUnitCost;
                    }
                    $stockQty += $rem;
                    $costValue += ($rem * $unitCost);
                }
                $avgUnitCost = $stockQty > 0 ? round($costValue / $stockQty, 2) : $baseUnitCost;
                $nearestExpiry = $product->batches->first()?->expiry_date
                    ? Carbon::parse($product->batches->first()->expiry_date)->toDateString()
                    : null;
            } else {
                $stockQty = max(0, (int) $product->stock_quantity);
                $avgUnitCost = $baseUnitCost;
                $costValue = round($stockQty * $avgUnitCost, 2);
                $nearestExpiry = null;
            }

            $retailValue = round($stockQty * $baseSellingPrice, 2);
            $costValue = round($costValue, 2);
            $potentialProfit = round($retailValue - $costValue, 2);
            $reorderLevel = max(0, (int) $product->reorder_level);

            if ($stockQty <= 0) {
                $itemStatus = 'out_of_stock';
            } elseif ($stockQty <= $reorderLevel) {
                $itemStatus = 'low_stock';
            } else {
                $itemStatus = 'in_stock';
            }

            if ($stockStatus !== 'all' && $itemStatus !== $stockStatus) {
                continue;
            }

            $matchedProductIds[] = $product->id;
            $deptKey = $product->product_type ?: 'grocery';
            $categoryName = $product->productCategory?->name ?: ($product->category ?: 'Uncategorized');

            $row = [
                'id' => $product->id,
                'sku' => $product->sku,
                'brand_name' => $product->brand_name,
                'generic_name' => $product->generic_name,
                'dosage_strength' => $product->dosage_strength,
                'product_type' => $deptKey,
                'category' => $categoryName,
                'track_batch_expiry' => (bool) $product->track_batch_expiry,
                'base_uom' => $baseUomLabel,
                'stock_qty' => $stockQty,
                'reorder_level' => $reorderLevel,
                'deficit' => max(0, $reorderLevel - $stockQty),
                'avg_unit_cost' => round($avgUnitCost, 2),
                'selling_price' => round($baseSellingPrice, 2),
                'cost_value' => $costValue,
                'retail_value' => $retailValue,
                'potential_profit' => $potentialProfit,
                'status' => $itemStatus,
                'active_batches_count' => $product->track_batch_expiry ? $product->batches->count() : 0,
                'nearest_expiry' => $nearestExpiry,
            ];

            $inventoryItems[] = $row;

            if ($itemStatus === 'out_of_stock') {
                $outOfStockCount++;
                $lowStockItems[] = $row;
            } elseif ($itemStatus === 'low_stock') {
                $lowStockCount++;
                $lowStockItems[] = $row;
            }

            if ($product->track_batch_expiry) {
                $fefoSkuCount++;
            } else {
                $simpleSkuCount++;
            }

            $totalUnitsOnHand += $stockQty;
            $totalCostValue += $costValue;
            $totalRetailValue += $retailValue;

            if (isset($departmentMap[$deptKey])) {
                $departmentMap[$deptKey]['sku_count'] += 1;
                $departmentMap[$deptKey]['units_on_hand'] += $stockQty;
                $departmentMap[$deptKey]['cost_value'] += $costValue;
                $departmentMap[$deptKey]['retail_value'] += $retailValue;
                $departmentMap[$deptKey]['potential_profit'] += $potentialProfit;
                if ($itemStatus === 'low_stock') {
                    $departmentMap[$deptKey]['low_stock_count'] += 1;
                } elseif ($itemStatus === 'out_of_stock') {
                    $departmentMap[$deptKey]['out_of_stock_count'] += 1;
                }
            }
        }

        // Sort low-stock list so Out of Stock and largest deficits appear first
        usort($lowStockItems, function (array $a, array $b): int {
            if ($a['status'] !== $b['status']) {
                return $a['status'] === 'out_of_stock' ? -1 : 1;
            }

            return $b['deficit'] <=> $a['deficit'];
        });

        // 2. Expiry & Expired FEFO Batches Watchlist
        $cutoffDate = $today->copy()->addDays($expiryWindow)->toDateString();
        $batchQuery = ProductBatch::query()
            ->with(['product:id,sku,brand_name,generic_name,dosage_strength,product_type', 'product.baseUnit.unitOfMeasure'])
            ->where('quantity_remaining', '>', 0)
            ->whereDate('expiry_date', '<=', $cutoffDate)
            ->orderBy('expiry_date', 'asc');

        if (! empty($matchedProductIds)) {
            $batchQuery->whereIn('product_id', $matchedProductIds);
        } elseif ($search !== '' || $department !== 'all' || $category !== 'all' || $trackingMode === 'simple' || $stockStatus !== 'all') {
            $batchQuery->whereRaw('1 = 0');
        }

        $expiringBatches = [];
        $expiredBatchCount = 0;
        $expiringSoonCount = 0;
        $atRiskValue = 0.0;

        foreach ($batchQuery->get() as $batch) {
            $expDate = Carbon::parse($batch->expiry_date)->startOfDay();
            $daysLeft = (int) $today->diffInDays($expDate, false);
            $rem = (int) $batch->quantity_remaining;
            $unitCost = (float) ($batch->unit_cost ?? 0);
            $val = round($rem * $unitCost, 2);

            if ($daysLeft <= 0) {
                $state = 'expired';
                $expiredBatchCount++;
            } elseif ($daysLeft <= 30) {
                $state = 'critical';
                $expiringSoonCount++;
            } else {
                $state = 'near_expiry';
                $expiringSoonCount++;
            }

            $atRiskValue += $val;

            $expiringBatches[] = [
                'id' => $batch->id,
                'batch_number' => $batch->batch_number,
                'product_id' => $batch->product_id,
                'sku' => $batch->product?->sku ?? '',
                'brand_name' => $batch->product?->brand_name ?? 'Unknown',
                'generic_name' => $batch->product?->generic_name,
                'dosage_strength' => $batch->product?->dosage_strength,
                'base_uom' => $batch->product?->baseUnit?->unitOfMeasure?->short_code
                    ?: ($batch->product?->baseUnit?->unitOfMeasure?->name ?: 'unit'),
                'expiry_date' => $expDate->toDateString(),
                'days_left' => $daysLeft,
                'quantity_remaining' => $rem,
                'unit_cost' => round($unitCost, 2),
                'at_risk_value' => $val,
                'supplier_name' => $batch->supplier_name,
                'state' => $state,
                'status' => $batch->status,
            ];
        }

        // 3. Stock Movement Summary for selected date period
        $movementQuery = StockMovement::query()
            ->with(['product:id,sku,brand_name', 'unitOfMeasure:id,short_code,name', 'user:id,name'])
            ->whereBetween('created_at', [$dateFrom, $dateTo]);

        if (! empty($matchedProductIds)) {
            $movementQuery->whereIn('product_id', $matchedProductIds);
        } elseif ($search !== '' || $department !== 'all' || $category !== 'all' || $trackingMode !== 'all' || $stockStatus !== 'all') {
            $movementQuery->whereRaw('1 = 0');
        }

        $allMovements = $movementQuery->orderByDesc('id')->get();
        $stockInUnits = 0;
        $salesOutUnits = 0;
        $adjustOutUnits = 0;
        $wasteOutUnits = 0;

        foreach ($allMovements as $mv) {
            $qtyBase = (int) round((float) $mv->quantity_in_base_units);
            if ($qtyBase > 0) {
                $stockInUnits += $qtyBase;
            } elseif ($mv->movement_type === 'sale') {
                $salesOutUnits += abs($qtyBase);
            } elseif ($mv->movement_type === 'waste_expired') {
                $wasteOutUnits += abs($qtyBase);
            } else {
                $adjustOutUnits += abs($qtyBase);
            }
        }

        $recentMovements = $allMovements->take(50)->map(fn (StockMovement $mv) => [
            'id' => $mv->id,
            'created_at' => $mv->created_at?->toISOString(),
            'sku' => $mv->product?->sku ?? '',
            'brand_name' => $mv->product?->brand_name ?? 'Unknown',
            'movement_type' => $mv->movement_type,
            'quantity_in_base_units' => (int) round((float) $mv->quantity_in_base_units),
            'balance_after' => (int) round((float) $mv->balance_after),
            'reference_id' => $mv->reference_id,
            'user_name' => $mv->user?->name ?? 'System',
            'notes' => $mv->notes,
        ])->values()->all();

        $potentialGrossProfit = round($totalRetailValue - $totalCostValue, 2);
        $potentialMarginPct = $totalRetailValue > 0
            ? round(($potentialGrossProfit / $totalRetailValue) * 100, 2)
            : 0.0;

        $departmentBreakdown = array_values(array_map(function (array $d): array {
            $d['cost_value'] = round($d['cost_value'], 2);
            $d['retail_value'] = round($d['retail_value'], 2);
            $d['potential_profit'] = round($d['potential_profit'], 2);

            return $d;
        }, $departmentMap));

        $categories = Category::query()
            ->where('is_active', true)
            ->orderBy('name', 'asc')
            ->pluck('name')
            ->values()
            ->all();

        return [
            'filters' => [
                'department' => $department,
                'category' => $category,
                'tracking_mode' => $trackingMode,
                'stock_status' => $stockStatus,
                'expiry_window' => $expiryWindow,
                'search' => $search,
                'date_from' => $dateFrom->toDateString(),
                'date_to' => $dateTo->toDateString(),
            ],
            'categories' => $categories,
            'summary' => [
                'total_skus' => count($inventoryItems),
                'fefo_skus' => $fefoSkuCount,
                'simple_skus' => $simpleSkuCount,
                'total_units_on_hand' => $totalUnitsOnHand,
                'total_cost_value' => round($totalCostValue, 2),
                'total_retail_value' => round($totalRetailValue, 2),
                'potential_gross_profit' => $potentialGrossProfit,
                'potential_margin_pct' => $potentialMarginPct,
                'low_stock_count' => $lowStockCount,
                'out_of_stock_count' => $outOfStockCount,
                'expiring_soon_count' => $expiringSoonCount,
                'expired_batch_count' => $expiredBatchCount,
                'at_risk_value' => round($atRiskValue, 2),
            ],
            'movementSummary' => [
                'total_records' => $allMovements->count(),
                'stock_in_units' => $stockInUnits,
                'sales_out_units' => $salesOutUnits,
                'adjust_out_units' => $adjustOutUnits,
                'waste_out_units' => $wasteOutUnits,
                'net_change_units' => $stockInUnits - ($salesOutUnits + $adjustOutUnits + $wasteOutUnits),
            ],
            'departmentBreakdown' => $departmentBreakdown,
            'inventoryItems' => $inventoryItems,
            'lowStockItems' => $lowStockItems,
            'expiringBatches' => $expiringBatches,
            'recentMovements' => $recentMovements,
            'generatedAt' => Carbon::now()->format('M d, Y h:i A'),
        ];
    }
}
