<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>{{ $isSingleDay ? 'Daily Sales Report' : 'Period Sales Report' }} - {{ $filters['date_from'] }}</title>
    <style>
        @page {
            size: A4 portrait;
            margin: 26px 28px 42px 28px;
        }

        * {
            box-sizing: border-box;
        }

        body {
            font-family: 'DejaVu Sans', sans-serif;
            font-size: 9px;
            line-height: 1.35;
            color: #0f172a;
            margin: 0;
            padding: 0;
        }

        .peso {
            font-family: 'DejaVu Sans', sans-serif;
        }

        .header-table {
            width: 100%;
            border-collapse: collapse;
            border-bottom: 2px solid #0f172a;
            padding-bottom: 8px;
            margin-bottom: 12px;
        }

        .header-table td {
            vertical-align: top;
            padding-bottom: 8px;
        }

        .store-title {
            font-size: 14px;
            font-weight: bold;
            letter-spacing: 0.4px;
            color: #0f172a;
            margin: 0 0 2px 0;
        }

        .store-sub {
            font-size: 9px;
            color: #334155;
            margin: 0 0 1px 0;
        }

        .store-meta {
            font-size: 8px;
            color: #64748b;
            margin: 0;
        }

        .report-badge {
            display: inline-block;
            background-color: #0f172a;
            color: #ffffff;
            font-size: 9px;
            font-weight: bold;
            letter-spacing: 0.5px;
            padding: 3px 8px;
            border-radius: 3px;
            margin-bottom: 4px;
        }

        .meta-line {
            font-size: 8.5px;
            color: #334155;
            margin: 1px 0;
        }

        .meta-label {
            color: #64748b;
        }

        /* KPI Strip */
        .kpi-table {
            width: 100%;
            border-collapse: separate;
            border-spacing: 6px 0;
            margin: 0 -6px 12px -6px;
        }

        .kpi-box {
            width: 25%;
            border: 1px solid #cbd5e1;
            background-color: #f8fafc;
            padding: 7px 8px;
            vertical-align: top;
        }

        .kpi-box-highlight {
            width: 25%;
            border: 1px solid #6ee7b7;
            background-color: #ecfdf5;
            padding: 7px 8px;
            vertical-align: top;
        }

        .kpi-label {
            font-size: 7.5px;
            font-weight: bold;
            text-transform: uppercase;
            color: #64748b;
            margin: 0 0 3px 0;
        }

        .kpi-label-emerald {
            color: #065f46;
        }

        .kpi-value {
            font-size: 12px;
            font-weight: bold;
            color: #0f172a;
            margin: 0 0 2px 0;
        }

        .kpi-value-rose {
            color: #be123c;
        }

        .kpi-value-emerald {
            color: #047857;
        }

        .kpi-sub {
            font-size: 7.5px;
            color: #64748b;
            margin: 0;
        }

        /* Section Boxes & Data Tables */
        .section-wrapper {
            margin-bottom: 12px;
        }

        .avoid-break {
            page-break-inside: avoid;
        }

        .section-title-bar {
            background-color: #e2e8f0;
            border: 1px solid #94a3b8;
            border-bottom: none;
            padding: 4px 7px;
            font-size: 8.5px;
            font-weight: bold;
            text-transform: uppercase;
            color: #0f172a;
        }

        .section-subtitle {
            float: right;
            font-weight: normal;
            font-size: 7.5px;
            color: #475569;
            text-transform: none;
        }

        table.data-table {
            width: 100%;
            border-collapse: collapse;
            border: 1px solid #94a3b8;
        }

        table.data-table thead {
            display: table-header-group;
        }

        table.data-table tfoot {
            display: table-row-group;
        }

        table.data-table tr {
            page-break-inside: avoid;
        }

        table.data-table th {
            background-color: #f1f5f9;
            color: #334155;
            font-size: 7.8px;
            font-weight: bold;
            text-align: left;
            padding: 4px 6px;
            border-bottom: 1px solid #94a3b8;
            border-right: 1px solid #e2e8f0;
        }

        table.data-table td {
            padding: 3.5px 6px;
            font-size: 8px;
            color: #1e293b;
            border-bottom: 1px solid #e2e8f0;
            border-right: 1px solid #f1f5f9;
            vertical-align: top;
        }

        table.data-table tr.alt-row td {
            background-color: #f8fafc;
        }

        table.data-table tr.deduction-row td {
            background-color: #fff1f2;
            color: #9f1239;
        }

        table.data-table tr.dark-total-row td {
            background-color: #0f172a;
            color: #ffffff;
            font-weight: bold;
            font-size: 8.5px;
            padding: 5px 6px;
            border-color: #0f172a;
        }

        table.data-table tfoot td {
            background-color: #e2e8f0;
            color: #0f172a;
            font-weight: bold;
            font-size: 8.2px;
            padding: 4.5px 6px;
            border-top: 1.5px solid #64748b;
        }

        .text-right {
            text-align: right !important;
        }

        .text-center {
            text-align: center !important;
        }

        .font-bold {
            font-weight: bold;
        }

        .text-rose {
            color: #be123c !important;
        }

        .text-emerald {
            color: #047857 !important;
        }

        .text-muted {
            color: #64748b !important;
        }

        /* Two-column layout table */
        .two-col-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 12px;
        }

        .two-col-left {
            width: 45%;
            vertical-align: top;
            padding-right: 6px;
        }

        .two-col-right {
            width: 55%;
            vertical-align: top;
            padding-left: 6px;
        }

        /* Signatories */
        .signatories-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 22px;
            page-break-inside: avoid;
        }

        .signatories-table td {
            width: 33.33%;
            vertical-align: bottom;
            padding: 0 10px;
        }

        .sig-caption {
            font-size: 7.5px;
            font-weight: bold;
            text-transform: uppercase;
            color: #64748b;
            margin-bottom: 24px;
        }

        .sig-line {
            border-bottom: 1px solid #0f172a;
            font-size: 8.5px;
            font-weight: bold;
            color: #0f172a;
            padding-bottom: 2px;
            min-height: 13px;
        }

        .sig-role {
            font-size: 7.5px;
            color: #64748b;
            margin-top: 2px;
        }
    </style>
</head>
<body>
    @php
        $peso = fn ($val) => '&#8369;' . number_format((float) ($val ?? 0), 2);
        $totalDeductions = (float) $summary['vat_relief_amount'] + (float) $summary['discount_amount'];
    @endphp

    <!-- 1. OFFICIAL PHARMACY LETTERHEAD -->
    <table class="header-table">
        <tr>
            <td style="width: 56%;">
                <div class="store-title">{{ strtoupper($business['business_name'] ?? 'SamPOS') }}</div>
                @if(!empty($business['business_tagline']))
                    <div class="store-sub">{{ $business['business_tagline'] }}</div>
                @endif
                @php
                    $regulatoryMeta = array_values(array_filter([
                        !empty($business['tin_number']) ? 'TIN: ' . $business['tin_number'] : null,
                        !empty($business['fda_lto_number']) ? 'FDA LTO No: ' . $business['fda_lto_number'] : null,
                    ]));
                @endphp
                @if(count($regulatoryMeta) > 0)
                    <div class="store-meta">{!! implode(' &bull; ', array_map('e', $regulatoryMeta)) !!}</div>
                @endif
                @if(!empty($business['business_address']))
                    <div class="store-meta">{{ $business['business_address'] }}</div>
                @endif
            </td>
            <td style="width: 44%; text-align: right;">
                <div class="report-badge">
                    {{ $isSingleDay ? 'DAILY SALES & BIR TAX REPORT' : 'PERIOD SALES & BIR TAX REPORT' }}
                </div>
                <div class="meta-line">
                    <span class="meta-label">Period:</span>
                    <strong>
                        @if($isSingleDay)
                            {{ \Carbon\Carbon::parse($filters['date_from'])->format('M d, Y') }}
                        @else
                            {{ \Carbon\Carbon::parse($filters['date_from'])->format('M d, Y') }} &mdash; {{ \Carbon\Carbon::parse($filters['date_to'])->format('M d, Y') }}
                        @endif
                    </strong>
                </div>
                <div class="meta-line">
                    <span class="meta-label">Scope:</span>
                    <strong>{{ $selectedCashierLabel }} &bull; {{ $selectedPaymentLabel }}</strong>
                </div>
                <div class="meta-line">
                    <span class="meta-label">Invoice Seq:</span>
                    <strong>
                        @if(!empty($summary['first_invoice']) && !empty($summary['last_invoice']))
                            {{ $summary['first_invoice'] }} &rarr; {{ $summary['last_invoice'] }}
                        @else
                            No Completed Invoices
                        @endif
                    </strong>
                </div>
                <div class="meta-line" style="font-size: 7.5px; color: #64748b;">
                    Generated: {{ \Carbon\Carbon::parse($generatedAt)->format('M d, Y h:i A') }}
                </div>
            </td>
        </tr>
    </table>

    <!-- 2. EXECUTIVE KPI SUMMARY -->
    <table class="kpi-table avoid-break">
        <tr>
            <td class="kpi-box">
                <div class="kpi-label">Gross Sales</div>
                <div class="kpi-value">{!! $peso($summary['gross_sales']) !!}</div>
                <div class="kpi-sub">{{ $summary['tx_count'] }} completed tx &bull; {{ $summary['items_dispensed'] }} units</div>
            </td>
            <td class="kpi-box">
                <div class="kpi-label">VAT Relief &amp; Discounts</div>
                <div class="kpi-value kpi-value-rose">-{!! $peso($totalDeductions) !!}</div>
                <div class="kpi-sub">Relief {!! $peso($summary['vat_relief_amount']) !!} &bull; Disc {!! $peso($summary['discount_amount']) !!}</div>
            </td>
            <td class="kpi-box-highlight">
                <div class="kpi-label kpi-label-emerald">Net Sales Collected</div>
                <div class="kpi-value kpi-value-emerald">{!! $peso($summary['net_sales']) !!}</div>
                <div class="kpi-sub">Avg Basket: {!! $peso($summary['average_basket']) !!}</div>
            </td>
            <td class="kpi-box">
                <div class="kpi-label">Est. Gross Profit (Ex-VAT)</div>
                <div class="kpi-value">{!! $peso($summary['gross_profit']) !!}</div>
                <div class="kpi-sub">COGS {!! $peso($summary['estimated_cogs']) !!} &bull; Margin {{ number_format((float) $summary['gross_margin_pct'], 1) }}%</div>
            </td>
        </tr>
    </table>

    <!-- 3. SIDE-BY-SIDE: BIR TAX BREAKDOWN & PAYMENT METHOD RECONCILIATION -->
    <table class="two-col-table avoid-break">
        <tr>
            <td class="two-col-left">
                <div class="section-title-bar">
                    BIR Tax &amp; Statutory Summary
                    <span class="section-subtitle">RA 9994 / RA 10754</span>
                </div>
                <table class="data-table">
                    <tbody>
                        <tr>
                            <td>Gross Sales (Before Deductions)</td>
                            <td class="text-right font-bold">{!! $peso($summary['gross_sales']) !!}</td>
                        </tr>
                        <tr class="alt-row">
                            <td>VATable Sales (Net of 12% VAT)</td>
                            <td class="text-right">{!! $peso($summary['vatable_sales']) !!}</td>
                        </tr>
                        <tr>
                            <td>12% Output VAT</td>
                            <td class="text-right">{!! $peso($summary['vat_amount']) !!}</td>
                        </tr>
                        <tr class="alt-row">
                            <td>VAT-Exempt Sales</td>
                            <td class="text-right">{!! $peso($summary['vat_exempt_sales']) !!}</td>
                        </tr>
                        <tr>
                            <td>Zero-Rated Sales</td>
                            <td class="text-right">{!! $peso($summary['zero_rated_sales']) !!}</td>
                        </tr>
                        <tr class="deduction-row">
                            <td>Less: 12% VAT Relief (SC / PWD)</td>
                            <td class="text-right">-{!! $peso($summary['vat_relief_amount']) !!}</td>
                        </tr>
                        <tr class="deduction-row">
                            <td>Less: Senior / PWD 20% Discounts</td>
                            <td class="text-right">-{!! $peso($summary['statutory_discount_amount']) !!}</td>
                        </tr>
                        <tr class="deduction-row">
                            <td>Less: Regular / Promo Discounts</td>
                            <td class="text-right">-{!! $peso($summary['promo_discount_amount']) !!}</td>
                        </tr>
                        <tr class="dark-total-row">
                            <td>TOTAL NET SALES COLLECTED</td>
                            <td class="text-right">{!! $peso($summary['net_sales']) !!}</td>
                        </tr>
                        @if(($summary['cancelled_count'] ?? 0) > 0)
                            <tr>
                                <td class="text-muted">Voided / Cancelled / Refunded ({{ $summary['cancelled_count'] }} tx)</td>
                                <td class="text-right text-muted">{!! $peso($summary['cancelled_amount']) !!}</td>
                            </tr>
                        @endif
                    </tbody>
                </table>
            </td>

            <td class="two-col-right">
                <div class="section-title-bar">
                    Collection by Payment Method
                    <span class="section-subtitle">Tender Audit</span>
                </div>
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Method</th>
                            <th class="text-right">Tx</th>
                            <th class="text-right">Gross</th>
                            <th class="text-right">Deductions</th>
                            <th class="text-right">Net Collected</th>
                            <th class="text-right">Share</th>
                        </tr>
                    </thead>
                    <tbody>
                        @foreach($paymentBreakdown as $idx => $row)
                            <tr class="{{ $idx % 2 === 1 ? 'alt-row' : '' }}">
                                <td class="font-bold">{{ $row['label'] }}</td>
                                <td class="text-right">{{ $row['tx_count'] }}</td>
                                <td class="text-right">{!! $peso($row['gross_sales']) !!}</td>
                                <td class="text-right text-rose">
                                    {!! $row['deductions'] > 0 ? '-' . $peso($row['deductions']) : $peso(0) !!}
                                </td>
                                <td class="text-right font-bold">{!! $peso($row['net_sales']) !!}</td>
                                <td class="text-right text-muted">{{ number_format((float) $row['share_pct'], 1) }}%</td>
                            </tr>
                        @endforeach
                    </tbody>
                    <tfoot>
                        <tr>
                            <td>TOTAL</td>
                            <td class="text-right">{{ $summary['tx_count'] }}</td>
                            <td class="text-right">{!! $peso($summary['gross_sales']) !!}</td>
                            <td class="text-right text-rose">
                                {!! $totalDeductions > 0 ? '-' . $peso($totalDeductions) : $peso(0) !!}
                            </td>
                            <td class="text-right text-emerald">{!! $peso($summary['net_sales']) !!}</td>
                            <td class="text-right">{{ $summary['net_sales'] > 0 ? '100.0%' : '0.0%' }}</td>
                        </tr>
                    </tfoot>
                </table>
            </td>
        </tr>
    </table>

    <!-- 4. DEPARTMENT PERFORMANCE -->
    <div class="section-wrapper avoid-break">
        <div class="section-title-bar">
            Sales &amp; Margin by Store Department
            <span class="section-subtitle">Pharmacy (FEFO) vs. Grocery &amp; Medical Supplies</span>
        </div>
        <table class="data-table">
            <thead>
                <tr>
                    <th>Department</th>
                    <th class="text-right">Line Items</th>
                    <th class="text-right">Units Sold</th>
                    <th class="text-right">Gross Sales</th>
                    <th class="text-right">Net Sales</th>
                    <th class="text-right">Est. COGS</th>
                    <th class="text-right">Est. Profit (Ex-VAT)</th>
                    <th class="text-right">Share</th>
                </tr>
            </thead>
            <tbody>
                @foreach($departmentBreakdown as $idx => $dept)
                    <tr class="{{ $idx % 2 === 1 ? 'alt-row' : '' }}">
                        <td class="font-bold">{{ $dept['label'] }}</td>
                        <td class="text-right">{{ $dept['line_count'] }}</td>
                        <td class="text-right">{{ $dept['units_sold'] }}</td>
                        <td class="text-right">{!! $peso($dept['gross_sales']) !!}</td>
                        <td class="text-right font-bold">{!! $peso($dept['net_sales']) !!}</td>
                        <td class="text-right">{!! $peso($dept['estimated_cogs']) !!}</td>
                        <td class="text-right text-emerald font-bold">{!! $peso($dept['gross_profit']) !!}</td>
                        <td class="text-right text-muted">{{ number_format((float) $dept['share_pct'], 1) }}%</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    </div>

    <!-- 5. DAILY SALES & TAX SCHEDULE -->
    <div class="section-wrapper">
        <div class="section-title-bar">
            Daily Sales &amp; BIR Tax Schedule
            <span class="section-subtitle">{{ count($dailyBreakdown) }} Active Sales Day(s)</span>
        </div>
        <table class="data-table">
            <thead>
                <tr>
                    <th>Date</th>
                    <th>Invoice Sequence</th>
                    <th class="text-right">Tx</th>
                    <th class="text-right">Gross Sales</th>
                    <th class="text-right">VATable</th>
                    <th class="text-right">VAT-Exempt</th>
                    <th class="text-right">12% VAT</th>
                    <th class="text-right">Relief &amp; Disc</th>
                    <th class="text-right">Net Sales</th>
                    <th class="text-right">Est. Profit</th>
                </tr>
            </thead>
            <tbody>
                @forelse($dailyBreakdown as $idx => $day)
                    @php $dayDed = (float) $day['vat_relief_amount'] + (float) $day['discount_amount']; @endphp
                    <tr class="{{ $idx % 2 === 1 ? 'alt-row' : '' }}">
                        <td class="font-bold">{{ \Carbon\Carbon::parse($day['date'])->format('M d, Y') }}</td>
                        <td>
                            @if($day['first_invoice'] === $day['last_invoice'])
                                {{ $day['first_invoice'] }}
                            @else
                                {{ $day['first_invoice'] }} &rarr; {{ $day['last_invoice'] }}
                            @endif
                        </td>
                        <td class="text-right">{{ $day['tx_count'] }}</td>
                        <td class="text-right">{!! $peso($day['gross_sales']) !!}</td>
                        <td class="text-right">{!! $peso($day['vatable_sales']) !!}</td>
                        <td class="text-right">{!! $peso($day['vat_exempt_sales']) !!}</td>
                        <td class="text-right">{!! $peso($day['vat_amount']) !!}</td>
                        <td class="text-right text-rose">
                            {!! $dayDed > 0 ? '-' . $peso($dayDed) : $peso(0) !!}
                        </td>
                        <td class="text-right font-bold">{!! $peso($day['net_sales']) !!}</td>
                        <td class="text-right text-emerald font-bold">{!! $peso($day['gross_profit']) !!}</td>
                    </tr>
                @empty
                    <tr>
                        <td colspan="10" class="text-center text-muted" style="padding: 12px;">
                            No completed sales recorded for the selected period and filters.
                        </td>
                    </tr>
                @endforelse
            </tbody>
            @if(count($dailyBreakdown) > 0)
                <tfoot>
                    <tr>
                        <td colspan="2">PERIOD TOTAL</td>
                        <td class="text-right">{{ $summary['tx_count'] }}</td>
                        <td class="text-right">{!! $peso($summary['gross_sales']) !!}</td>
                        <td class="text-right">{!! $peso($summary['vatable_sales']) !!}</td>
                        <td class="text-right">{!! $peso($summary['vat_exempt_sales']) !!}</td>
                        <td class="text-right">{!! $peso($summary['vat_amount']) !!}</td>
                        <td class="text-right text-rose">
                            {!! $totalDeductions > 0 ? '-' . $peso($totalDeductions) : $peso(0) !!}
                        </td>
                        <td class="text-right text-emerald">{!! $peso($summary['net_sales']) !!}</td>
                        <td class="text-right text-emerald">{!! $peso($summary['gross_profit']) !!}</td>
                    </tr>
                </tfoot>
            @endif
        </table>
    </div>

    <!-- 6. TOP SELLING ITEMS -->
    @if(count($topProducts) > 0)
        <div class="section-wrapper avoid-break">
            <div class="section-title-bar">
                Top Selling Items (Top {{ count($topProducts) }})
                <span class="section-subtitle">Ranked by Net Sales</span>
            </div>
            <table class="data-table">
                <thead>
                    <tr>
                        <th style="width: 22px;">#</th>
                        <th style="width: 72px;">SKU</th>
                        <th>Item Description</th>
                        <th style="width: 65px;">Dept</th>
                        <th class="text-right" style="width: 48px;">Qty</th>
                        <th class="text-right" style="width: 55px;">Base Units</th>
                        <th class="text-right" style="width: 72px;">Net Sales</th>
                        <th class="text-right" style="width: 68px;">Est. COGS</th>
                        <th class="text-right" style="width: 68px;">Est. Profit</th>
                    </tr>
                </thead>
                <tbody>
                    @foreach($topProducts as $idx => $item)
                        <tr class="{{ $idx % 2 === 1 ? 'alt-row' : '' }}">
                            <td class="text-muted">{{ $idx + 1 }}</td>
                            <td>{{ $item['sku'] }}</td>
                            <td class="font-bold">{{ $item['name'] }}</td>
                            <td>
                                @if($item['product_type'] === 'medicine')
                                    Pharmacy
                                @elseif($item['product_type'] === 'medical_supply')
                                    Med Supply
                                @else
                                    Grocery
                                @endif
                            </td>
                            <td class="text-right">{{ $item['qty_sold'] }}</td>
                            <td class="text-right text-muted">{{ $item['base_units_sold'] }}</td>
                            <td class="text-right font-bold">{!! $peso($item['net_sales']) !!}</td>
                            <td class="text-right">{!! $peso($item['estimated_cogs']) !!}</td>
                            <td class="text-right text-emerald font-bold">{!! $peso($item['gross_profit']) !!}</td>
                        </tr>
                    @endforeach
                </tbody>
            </table>
        </div>
    @endif

    <!-- 7. OFFICIAL INVOICE REGISTER (OPTIONAL) -->
    @if($includeInvoices)
        <div class="section-wrapper">
            <div class="section-title-bar">
                Official Invoice Register
                <span class="section-subtitle">{{ count($transactions) }} Invoice(s)</span>
            </div>
            <table class="data-table">
                <thead>
                    <tr>
                        <th style="width: 92px;">Invoice #</th>
                        <th style="width: 82px;">Date &amp; Time</th>
                        <th style="width: 72px;">Cashier</th>
                        <th>Customer / Discount</th>
                        <th style="width: 45px;">Pay</th>
                        <th class="text-right" style="width: 65px;">Gross</th>
                        <th class="text-right" style="width: 62px;">Relief/Disc</th>
                        <th class="text-right" style="width: 68px;">Net Total</th>
                        <th class="text-center" style="width: 52px;">Status</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse($transactions as $idx => $tx)
                        @php
                            $txDed = (float) ($tx->vat_relief_amount ?? 0) + (float) ($tx->discount_amount ?? 0);
                        @endphp
                        <tr class="{{ $idx % 2 === 1 ? 'alt-row' : '' }}">
                            <td class="font-bold">{{ $tx->invoice_number }}</td>
                            <td>{{ $tx->created_at ? $tx->created_at->format('m/d/y h:i A') : '—' }}</td>
                            <td>{{ $tx->cashier?->name ?? 'Cashier' }}</td>
                            <td>
                                @if(!empty($tx->customer_name))
                                    <strong>{{ $tx->customer_name }}</strong>
                                    @if($tx->discountType?->name)
                                        <span class="text-muted">({{ $tx->discountType->name }})</span>
                                    @endif
                                @else
                                    <span class="text-muted">Walk-in</span>
                                @endif
                            </td>
                            <td>{{ strtoupper($tx->payment_method) }}</td>
                            <td class="text-right">{!! $peso($tx->subtotal) !!}</td>
                            <td class="text-right text-rose">
                                {!! $txDed > 0 ? '-' . $peso($txDed) : $peso(0) !!}
                            </td>
                            <td class="text-right font-bold">{!! $peso($tx->total_amount) !!}</td>
                            <td class="text-center font-bold {{ $tx->status === 'completed' ? 'text-emerald' : 'text-rose' }}">
                                {{ strtoupper($tx->status) }}
                            </td>
                        </tr>
                    @empty
                        <tr>
                            <td colspan="9" class="text-center text-muted" style="padding: 12px;">
                                No invoices recorded for the selected period.
                            </td>
                        </tr>
                    @endforelse
                </tbody>
            </table>
        </div>
    @endif

    <!-- 8. OFFICIAL AUDIT SIGNATORIES -->
    <table class="signatories-table">
        <tr>
            <td style="padding-left: 0;">
                <div class="sig-caption">Prepared By:</div>
                <div class="sig-line">{{ $preparedBy }}</div>
                <div class="sig-role">Signature over Printed Name / Date</div>
            </td>
            <td>
                <div class="sig-caption">Checked &amp; Verified By:</div>
                <div class="sig-line">&nbsp;</div>
                <div class="sig-role">Pharmacist / Shift Supervisor</div>
            </td>
            <td style="padding-right: 0;">
                <div class="sig-caption">Approved By:</div>
                <div class="sig-line">&nbsp;</div>
                <div class="sig-role">Store Owner / Bookkeeper</div>
            </td>
        </tr>
    </table>
</body>
</html>
