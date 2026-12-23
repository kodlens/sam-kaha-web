<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\BusinessSetting;
use App\Models\ProductUnit;
use App\Models\Transaction;
use App\Models\User;
use Carbon\Carbon;
use Dompdf\Dompdf;
use Dompdf\Options;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

class ReportController extends Controller
{
    /**
     * Display Printable Admin Reports (Daily / Period Sales & BIR Tax Summary).
     */
    public function index(Request $request): Response
    {
        $reportData = $this->buildSalesReportData($request);

        return Inertia::render('admin/reports/index', $reportData);
    }

    /**
     * Generate A4 PDF for the Daily / Period Sales & BIR Tax Report (inline preview/print or attachment download).
     */
    public function exportSalesPdf(Request $request): HttpResponse
    {
        $reportData = $this->buildSalesReportData($request);

        $filters = $reportData['filters'];
        $cashiers = $reportData['cashiers'];

        $selectedCashierLabel = 'All Cashiers';
        if ($filters['cashier_id'] !== 'all') {
            $matchedCashier = collect($cashiers)->firstWhere('id', (int) $filters['cashier_id']);
            $selectedCashierLabel = $matchedCashier?->name ?? 'Cashier #'.$filters['cashier_id'];
        }

        $selectedPaymentLabel = $filters['payment_method'] === 'all'
            ? 'All Payment Methods'
            : strtoupper($filters['payment_method']);

        $includeInvoices = $request->boolean('include_invoices', true);
        $isDownload = $request->boolean('download', false);
        $isSingleDay = $filters['date_from'] === $filters['date_to'];
        $business = BusinessSetting::currentData();
        $businessName = $business['business_name'];

        $html = view('reports.daily-sales-pdf', array_merge($reportData, [
            'business' => $business,
            'isSingleDay' => $isSingleDay,
            'selectedCashierLabel' => $selectedCashierLabel,
            'selectedPaymentLabel' => $selectedPaymentLabel,
            'includeInvoices' => $includeInvoices,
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

        // Stamp running footer & page numbers across all A4 pages (595.28 x 841.89 pt)
        $canvas = $dompdf->getCanvas();
        $font = $dompdf->getFontMetrics()->getFont('DejaVu Sans', 'normal');
        $canvas->page_text(
            28,
            815,
            "{$businessName} — Official Sales Report • Powered by SamPOS",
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
        $filename = $isSingleDay
            ? "{$slug}-sales-report_{$filters['date_from']}.pdf"
            : "{$slug}-sales-report_{$filters['date_from']}_to_{$filters['date_to']}.pdf";

        $disposition = $isDownload ? 'attachment' : 'inline';

        return response($dompdf->output(), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => "{$disposition}; filename=\"{$filename}\"",
        ]);
    }

    /**
     * Shared query & calculation engine for Web UI and A4 PDF output.
     *
     * @return array<string, mixed>
     */
    private function buildSalesReportData(Request $request): array
    {
        $rawFrom = $request->input('date_from', Carbon::today()->toDateString());
        $rawTo = $request->input('date_to', Carbon::today()->toDateString());

        try {
            $dateFrom = Carbon::parse($rawFrom)->startOfDay();
        } catch (\Throwable) {
            $dateFrom = Carbon::today()->startOfDay();
        }

        try {
            $dateTo = Carbon::parse($rawTo)->endOfDay();
        } catch (\Throwable) {
            $dateTo = Carbon::today()->endOfDay();
        }

        if ($dateFrom->gt($dateTo)) {
            [$dateFrom, $dateTo] = [$dateTo->copy()->startOfDay(), $dateFrom->copy()->endOfDay()];
        }

        $cashierId = $request->filled('cashier_id') && $request->input('cashier_id') !== 'all'
            ? (int) $request->input('cashier_id')
            : null;

        $paymentMethod = $request->filled('payment_method')
            && in_array($request->input('payment_method'), ['cash', 'gcash', 'maya', 'card'], true)
            ? (string) $request->input('payment_method')
            : null;

        $query = Transaction::with([
            'cashier:id,name',
            'discountType:id,name,code,is_statutory',
            'prescription',
            'items.product:id,sku,brand_name,generic_name,dosage_strength,dosage_form,product_type,classification,is_vatable',
            'items.batch:id,batch_number,unit_cost',
            'items.unitOfMeasure:id,name,short_code',
        ])
            ->whereBetween('created_at', [$dateFrom, $dateTo])
            ->orderBy('created_at', 'asc')
            ->orderBy('id', 'asc');

        if ($cashierId) {
            $query->where('cashier_id', $cashierId);
        }

        if ($paymentMethod) {
            $query->where('payment_method', $paymentMethod);
        }

        $allTransactions = $query->get();
        $completedTransactions = $allTransactions->where('status', 'completed')->values();
        $nonCompletedTransactions = $allTransactions->where('status', '!=', 'completed')->values();

        // Preload ProductUnit costs in a single query for accurate COGS calculation
        $productIds = $completedTransactions
            ->flatMap(fn (Transaction $tx) => $tx->items->pluck('product_id'))
            ->filter()
            ->unique()
            ->values();

        $unitCostLookup = [];
        $baseCostLookup = [];

        if ($productIds->isNotEmpty()) {
            $productUnits = ProductUnit::whereIn('product_id', $productIds)
                ->get(['product_id', 'unit_of_measure_id', 'cost', 'is_base_unit']);

            foreach ($productUnits as $pu) {
                $unitCostLookup[$pu->product_id][$pu->unit_of_measure_id] = (float) ($pu->cost ?? 0);
                if ($pu->is_base_unit) {
                    $baseCostLookup[$pu->product_id] = (float) ($pu->cost ?? 0);
                }
            }
        }

        $grossSales = 0.0;
        $vatableSales = 0.0;
        $vatExemptSales = 0.0;
        $vatAmount = 0.0;
        $vatReliefAmount = 0.0;
        $discountAmount = 0.0;
        $statutoryDiscountTotal = 0.0;
        $promoDiscountTotal = 0.0;
        $netSales = 0.0;
        $salesReturnsTotal = 0.0;
        $totalCogs = 0.0;
        $totalItemsDispensed = 0;

        $paymentMap = [
            'cash' => ['method' => 'cash', 'label' => 'Cash', 'tx_count' => 0, 'gross_sales' => 0.0, 'deductions' => 0.0, 'net_sales' => 0.0],
            'gcash' => ['method' => 'gcash', 'label' => 'GCash', 'tx_count' => 0, 'gross_sales' => 0.0, 'deductions' => 0.0, 'net_sales' => 0.0],
            'maya' => ['method' => 'maya', 'label' => 'Maya', 'tx_count' => 0, 'gross_sales' => 0.0, 'deductions' => 0.0, 'net_sales' => 0.0],
            'card' => ['method' => 'card', 'label' => 'Card (Debit/Credit)', 'tx_count' => 0, 'gross_sales' => 0.0, 'deductions' => 0.0, 'net_sales' => 0.0],
        ];

        $departmentMap = [
            'medicine' => [
                'department' => 'medicine',
                'label' => 'Pharmacy / Medicines',
                'line_count' => 0,
                'units_sold' => 0,
                'gross_sales' => 0.0,
                'net_sales' => 0.0,
                'estimated_cogs' => 0.0,
                'gross_profit' => 0.0,
            ],
            'grocery' => [
                'department' => 'grocery',
                'label' => 'Grocery & Convenience',
                'line_count' => 0,
                'units_sold' => 0,
                'gross_sales' => 0.0,
                'net_sales' => 0.0,
                'estimated_cogs' => 0.0,
                'gross_profit' => 0.0,
            ],
            'medical_supply' => [
                'department' => 'medical_supply',
                'label' => 'Medical Supplies',
                'line_count' => 0,
                'units_sold' => 0,
                'gross_sales' => 0.0,
                'net_sales' => 0.0,
                'estimated_cogs' => 0.0,
                'gross_profit' => 0.0,
            ],
        ];

        $dailyMap = [];
        $productAggMap = [];

        foreach ($completedTransactions as $tx) {
            $txGross = (float) $tx->subtotal;
            $txVatable = (float) $tx->vatable_sales;
            $txVatExempt = (float) $tx->vat_exempt_sales;
            $txVat = (float) $tx->vat_amount;
            $txVatRelief = (float) $tx->vat_relief_amount;
            $txDiscount = (float) $tx->discount_amount;
            $txNet = (float) $tx->total_amount;
            $txNetExVat = $txNet - $txVat;
            // Exchange sales: part of the total was paid with return credit, which was already
            // counted as revenue on the original sale. Only the collected amount is net sales.
            $txReturnCredit = (float) ($tx->return_credit_amount ?? 0);
            $txCollected = $txNet - $txReturnCredit;
            $salesReturnsTotal += $txReturnCredit;

            $grossSales += $txGross;
            $vatableSales += $txVatable;
            $vatExemptSales += $txVatExempt;
            $vatAmount += $txVat;
            $vatReliefAmount += $txVatRelief;
            $discountAmount += $txDiscount;
            $netSales += $txCollected;

            $txItemDiscount = (float) $tx->items->sum(fn ($it) => (float) ($it->discount_amount ?? 0));
            if ($tx->discountType && $tx->discountType->is_statutory) {
                $statutoryDiscountTotal += max(0.0, $txDiscount - $txItemDiscount);
                $promoDiscountTotal += $txItemDiscount;
            } else {
                $promoDiscountTotal += $txDiscount;
            }

            $pmKey = $tx->payment_method ?? 'cash';
            if (! isset($paymentMap[$pmKey])) {
                $paymentMap[$pmKey] = [
                    'method' => $pmKey,
                    'label' => strtoupper($pmKey),
                    'tx_count' => 0,
                    'gross_sales' => 0.0,
                    'deductions' => 0.0,
                    'net_sales' => 0.0,
                ];
            }
            $paymentMap[$pmKey]['tx_count'] += 1;
            $paymentMap[$pmKey]['gross_sales'] += $txGross;
            $paymentMap[$pmKey]['deductions'] += ($txVatRelief + $txDiscount);
            $paymentMap[$pmKey]['net_sales'] += $txCollected;

            $dayKey = $tx->created_at ? $tx->created_at->format('Y-m-d') : $dateFrom->format('Y-m-d');
            if (! isset($dailyMap[$dayKey])) {
                $dailyMap[$dayKey] = [
                    'date' => $dayKey,
                    'first_invoice' => $tx->invoice_number,
                    'last_invoice' => $tx->invoice_number,
                    'tx_count' => 0,
                    'gross_sales' => 0.0,
                    'vatable_sales' => 0.0,
                    'vat_exempt_sales' => 0.0,
                    'vat_amount' => 0.0,
                    'vat_relief_amount' => 0.0,
                    'discount_amount' => 0.0,
                    'net_sales' => 0.0,
                    'estimated_cogs' => 0.0,
                ];
            }
            $dailyMap[$dayKey]['last_invoice'] = $tx->invoice_number;
            $dailyMap[$dayKey]['tx_count'] += 1;
            $dailyMap[$dayKey]['gross_sales'] += $txGross;
            $dailyMap[$dayKey]['vatable_sales'] += $txVatable;
            $dailyMap[$dayKey]['vat_exempt_sales'] += $txVatExempt;
            $dailyMap[$dayKey]['vat_amount'] += $txVat;
            $dailyMap[$dayKey]['vat_relief_amount'] += $txVatRelief;
            $dailyMap[$dayKey]['discount_amount'] += $txDiscount;
            $dailyMap[$dayKey]['net_sales'] += $txCollected;

            $netRatio = $txGross > 0 ? ($txNet / $txGross) : 1.0;
            $netExVatRatio = $txGross > 0 ? ($txNetExVat / $txGross) : 1.0;

            foreach ($tx->items as $item) {
                $qty = (int) $item->quantity;
                $qtyBase = max($qty, (int) $item->quantity_in_base_units);
                $lineGross = (float) $item->subtotal;
                $lineNet = $lineGross * $netRatio;
                $lineNetExVat = $lineGross * $netExVatRatio;

                $totalItemsDispensed += $qty;

                $batchUnitCost = $item->batch ? (float) ($item->batch->unit_cost ?? 0) : 0.0;
                $packagedUnitCost = $unitCostLookup[$item->product_id][$item->unit_of_measure_id] ?? 0.0;
                $baseUnitCost = $baseCostLookup[$item->product_id] ?? 0.0;

                if ($batchUnitCost > 0) {
                    $lineCogs = $batchUnitCost * $qtyBase;
                } elseif ($packagedUnitCost > 0) {
                    $lineCogs = $packagedUnitCost * $qty;
                } elseif ($baseUnitCost > 0) {
                    $lineCogs = $baseUnitCost * $qtyBase;
                } else {
                    $lineCogs = 0.0;
                }

                $totalCogs += $lineCogs;
                $dailyMap[$dayKey]['estimated_cogs'] += $lineCogs;

                $deptKey = $item->product?->product_type ?? 'grocery';
                if (! isset($departmentMap[$deptKey])) {
                    $deptKey = 'grocery';
                }

                $departmentMap[$deptKey]['line_count'] += 1;
                $departmentMap[$deptKey]['units_sold'] += $qty;
                $departmentMap[$deptKey]['gross_sales'] += $lineGross;
                $departmentMap[$deptKey]['net_sales'] += $lineNet;
                $departmentMap[$deptKey]['estimated_cogs'] += $lineCogs;
                $departmentMap[$deptKey]['gross_profit'] += ($lineNetExVat - $lineCogs);

                $pid = $item->product_id;
                if ($pid) {
                    if (! isset($productAggMap[$pid])) {
                        $product = $item->product;
                        $productAggMap[$pid] = [
                            'product_id' => $pid,
                            'sku' => $product?->sku ?? 'N/A',
                            'name' => $product?->full_name ?? $product?->brand_name ?? 'Unknown Product',
                            'product_type' => $product?->product_type ?? 'grocery',
                            'tx_lines' => 0,
                            'qty_sold' => 0,
                            'base_units_sold' => 0,
                            'gross_sales' => 0.0,
                            'net_sales' => 0.0,
                            'estimated_cogs' => 0.0,
                            'gross_profit' => 0.0,
                        ];
                    }

                    $productAggMap[$pid]['tx_lines'] += 1;
                    $productAggMap[$pid]['qty_sold'] += $qty;
                    $productAggMap[$pid]['base_units_sold'] += $qtyBase;
                    $productAggMap[$pid]['gross_sales'] += $lineGross;
                    $productAggMap[$pid]['net_sales'] += $lineNet;
                    $productAggMap[$pid]['estimated_cogs'] += $lineCogs;
                    $productAggMap[$pid]['gross_profit'] += ($lineNetExVat - $lineCogs);
                }
            }
        }

        $txCount = $completedTransactions->count();
        $netRevenueExVat = $netSales - $vatAmount;
        $grossProfit = $netRevenueExVat - $totalCogs;
        $grossMarginPct = $netRevenueExVat > 0 ? round(($grossProfit / $netRevenueExVat) * 100, 2) : 0.0;

        $paymentBreakdown = collect($paymentMap)
            ->map(function (array $row) use ($netSales) {
                $row['gross_sales'] = round($row['gross_sales'], 2);
                $row['deductions'] = round($row['deductions'], 2);
                $row['net_sales'] = round($row['net_sales'], 2);
                $row['share_pct'] = $netSales > 0 ? round(($row['net_sales'] / $netSales) * 100, 1) : 0.0;

                return $row;
            })
            ->values()
            ->all();

        $departmentBreakdown = collect($departmentMap)
            ->map(function (array $row) use ($netSales) {
                $row['gross_sales'] = round($row['gross_sales'], 2);
                $row['net_sales'] = round($row['net_sales'], 2);
                $row['estimated_cogs'] = round($row['estimated_cogs'], 2);
                $row['gross_profit'] = round($row['gross_profit'], 2);
                $row['share_pct'] = $netSales > 0 ? round(($row['net_sales'] / $netSales) * 100, 1) : 0.0;

                return $row;
            })
            ->values()
            ->all();

        ksort($dailyMap);
        $dailyBreakdown = collect($dailyMap)
            ->map(function (array $row) {
                $netExVat = $row['net_sales'] - $row['vat_amount'];
                $row['gross_sales'] = round($row['gross_sales'], 2);
                $row['vatable_sales'] = round($row['vatable_sales'], 2);
                $row['vat_exempt_sales'] = round($row['vat_exempt_sales'], 2);
                $row['vat_amount'] = round($row['vat_amount'], 2);
                $row['vat_relief_amount'] = round($row['vat_relief_amount'], 2);
                $row['discount_amount'] = round($row['discount_amount'], 2);
                $row['net_sales'] = round($row['net_sales'], 2);
                $row['estimated_cogs'] = round($row['estimated_cogs'], 2);
                $row['gross_profit'] = round($netExVat - $row['estimated_cogs'], 2);

                return $row;
            })
            ->values()
            ->all();

        $topProducts = collect($productAggMap)
            ->sortByDesc('net_sales')
            ->take(15)
            ->map(function (array $row) {
                $row['gross_sales'] = round($row['gross_sales'], 2);
                $row['net_sales'] = round($row['net_sales'], 2);
                $row['estimated_cogs'] = round($row['estimated_cogs'], 2);
                $row['gross_profit'] = round($row['gross_profit'], 2);

                return $row;
            })
            ->values()
            ->all();

        $cashiers = User::orderBy('name')->get(['id', 'name', 'role']);

        return [
            'filters' => [
                'date_from' => $dateFrom->toDateString(),
                'date_to' => $dateTo->toDateString(),
                'cashier_id' => $cashierId ? (string) $cashierId : 'all',
                'payment_method' => $paymentMethod ?? 'all',
            ],
            'cashiers' => $cashiers,
            'summary' => [
                'tx_count' => $txCount,
                'cancelled_count' => $nonCompletedTransactions->count(),
                'cancelled_amount' => round((float) $nonCompletedTransactions->sum('total_amount'), 2),
                'items_dispensed' => $totalItemsDispensed,
                'sales_returns' => round($salesReturnsTotal, 2),
                'average_basket' => $txCount > 0 ? round($netSales / $txCount, 2) : 0.0,
                'first_invoice' => $completedTransactions->first()?->invoice_number,
                'last_invoice' => $completedTransactions->last()?->invoice_number,
                'gross_sales' => round($grossSales, 2),
                'vatable_sales' => round($vatableSales, 2),
                'vat_exempt_sales' => round($vatExemptSales, 2),
                'zero_rated_sales' => 0.0,
                'vat_amount' => round($vatAmount, 2),
                'vat_relief_amount' => round($vatReliefAmount, 2),
                'discount_amount' => round($discountAmount, 2),
                'statutory_discount_amount' => round($statutoryDiscountTotal, 2),
                'promo_discount_amount' => round($promoDiscountTotal, 2),
                'net_sales' => round($netSales, 2),
                'net_revenue_ex_vat' => round($netRevenueExVat, 2),
                'estimated_cogs' => round($totalCogs, 2),
                'gross_profit' => round($grossProfit, 2),
                'gross_margin_pct' => $grossMarginPct,
            ],
            'paymentBreakdown' => $paymentBreakdown,
            'departmentBreakdown' => $departmentBreakdown,
            'dailyBreakdown' => $dailyBreakdown,
            'topProducts' => $topProducts,
            'transactions' => $allTransactions->sortByDesc('id')->values(),
            'generatedAt' => Carbon::now()->toIso8601String(),
        ];
    }
}
