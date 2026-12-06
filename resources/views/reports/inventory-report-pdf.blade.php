<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Inventory Valuation &amp; Stock Report</title>
    <style>
        @page {
            size: A4 portrait;
            margin: 26px 28px 42px 28px;
        }
        * {
            box-sizing: border-box;
        }
        body {
            font-family: 'DejaVu Sans', Arial, sans-serif;
            font-size: 9px;
            color: #0f172a;
            margin: 0;
            padding: 0;
            line-height: 1.35;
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
            font-size: 15px;
            font-weight: 700;
            letter-spacing: 0.4px;
            margin: 0 0 2px 0;
        }
        .store-sub {
            font-size: 9px;
            color: #475569;
            margin: 0 0 2px 0;
        }
        .store-meta {
            font-size: 8px;
            color: #64748b;
            margin: 0;
        }
        .report-badge {
            display: inline-block;
            background: #0f172a;
            color: #ffffff;
            font-size: 8.5px;
            font-weight: 700;
            padding: 4px 8px;
            letter-spacing: 0.5px;
            margin-bottom: 4px;
        }
        .meta-line {
            font-size: 8px;
            color: #334155;
            margin: 1px 0;
        }
        .kpi-table {
            width: 100%;
            border-collapse: separate;
            border-spacing: 6px 0;
            margin: 0 -6px 12px -6px;
        }
        .kpi-card {
            width: 25%;
            border: 1px solid #cbd5e1;
            background: #f8fafc;
            padding: 7px 8px;
            vertical-align: top;
        }
        .kpi-label {
            font-size: 7.5px;
            font-weight: 700;
            text-transform: uppercase;
            color: #64748b;
            margin: 0 0 3px 0;
        }
        .kpi-value {
            font-size: 12px;
            font-weight: 700;
            color: #0f172a;
            margin: 0 0 2px 0;
        }
        .kpi-sub {
            font-size: 7.5px;
            color: #475569;
            margin: 0;
        }
        .section-title {
            font-size: 9.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            color: #0f172a;
            border-bottom: 1px solid #cbd5e1;
            padding-bottom: 3px;
            margin: 12px 0 6px 0;
        }
        table.data-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 10px;
            font-size: 8px;
        }
        table.data-table th {
            background: #f1f5f9;
            color: #334155;
            font-weight: 700;
            text-transform: uppercase;
            font-size: 7.2px;
            padding: 4px 5px;
            border-top: 1px solid #94a3b8;
            border-bottom: 1px solid #94a3b8;
            text-align: left;
        }
        table.data-table td {
            padding: 4px 5px;
            border-bottom: 1px solid #e2e8f0;
            vertical-align: top;
        }
        .num {
            text-align: right !important;
            white-space: nowrap;
        }
        .center {
            text-align: center !important;
        }
        .bold {
            font-weight: 700;
        }
        .muted {
            color: #64748b;
        }
        .badge-ok {
            color: #047857;
            font-weight: 700;
        }
        .badge-warn {
            color: #b45309;
            font-weight: 700;
        }
        .badge-danger {
            color: #b91c1c;
            font-weight: 700;
        }
        .tfoot-row td {
            border-top: 1.5px solid #0f172a;
            border-bottom: 1.5px solid #0f172a;
            background: #f8fafc;
            font-weight: 700;
        }
        .sign-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 18px;
            page-break-inside: avoid;
        }
        .sign-table td {
            width: 33.33%;
            padding-right: 16px;
            vertical-align: top;
        }
        .sign-line {
            border-bottom: 1px solid #0f172a;
            height: 22px;
            margin-bottom: 3px;
        }
    </style>
</head>
<body>
    @php
        $peso = fn ($val) => '&#8369;' . number_format((float) ($val ?? 0), 2);
        $regulatoryMeta = array_values(array_filter([
            !empty($business['tin_number']) ? 'TIN: ' . $business['tin_number'] : null,
            !empty($business['fda_lto_number']) ? 'FDA LTO No: ' . $business['fda_lto_number'] : null,
        ]));
    @endphp

    <!-- 1. LETTERHEAD -->
    <table class="header-table">
        <tr>
            <td style="width: 58%;">
                <div class="store-title">{{ strtoupper($business['business_name'] ?? 'SamPOS') }}</div>
                @if(!empty($business['business_tagline']))
                    <div class="store-sub">{{ $business['business_tagline'] }}</div>
                @endif
                @if(count($regulatoryMeta) > 0)
                    <div class="store-meta">{!! implode(' &bull; ', array_map('e', $regulatoryMeta)) !!}</div>
                @endif
                @if(!empty($business['business_address']))
                    <div class="store-meta">{{ $business['business_address'] }}</div>
                @endif
            </td>
            <td style="width: 42%; text-align: right;">
                <div class="report-badge">INVENTORY VALUATION &amp; STOCK REPORT</div>
                <div class="meta-line">Generated: <strong>{{ $generatedAt }}</strong></div>
                <div class="meta-line">
                    Scope: <strong>{{ strtoupper($filters['department']) }}</strong> &bull;
                    Mode: <strong>{{ strtoupper($filters['tracking_mode']) }}</strong> &bull;
                    Expiry: <strong>&le; {{ $filters['expiry_window'] }}d</strong>
                </div>
                <div class="meta-line">Prepared By: <strong>{{ $preparedBy }}</strong></div>
            </td>
        </tr>
    </table>

    <!-- 2. EXECUTIVE KPI SUMMARY -->
    <table class="kpi-table">
        <tr>
            <td class="kpi-card">
                <div class="kpi-label">Inventory Cost Value</div>
                <div class="kpi-value">{!! $peso($summary['total_cost_value']) !!}</div>
                <div class="kpi-sub">{{ number_format($summary['total_skus']) }} SKUs &bull; {{ number_format($summary['total_units_on_hand']) }} base units</div>
            </td>
            <td class="kpi-card">
                <div class="kpi-label">Est. Retail Value</div>
                <div class="kpi-value">{!! $peso($summary['total_retail_value']) !!}</div>
                <div class="kpi-sub">Est. Margin: {!! $peso($summary['potential_gross_profit']) !!} ({{ number_format($summary['potential_margin_pct'], 1) }}%)</div>
            </td>
            <td class="kpi-card">
                <div class="kpi-label">Low / Out of Stock</div>
                <div class="kpi-value">{{ $summary['low_stock_count'] }} / {{ $summary['out_of_stock_count'] }}</div>
                <div class="kpi-sub">{{ $summary['low_stock_count'] }} low stock &bull; {{ $summary['out_of_stock_count'] }} out of stock</div>
            </td>
            <td class="kpi-card">
                <div class="kpi-label">Expiry Watch (&le; {{ $filters['expiry_window'] }}d)</div>
                <div class="kpi-value">{{ $summary['expiring_soon_count'] + $summary['expired_batch_count'] }} Lots</div>
                <div class="kpi-sub">{{ $summary['expired_batch_count'] }} expired &bull; At-risk: {!! $peso($summary['at_risk_value']) !!}</div>
            </td>
        </tr>
    </table>

    <!-- 3. DEPARTMENT VALUATION BREAKDOWN -->
    <div class="section-title">Department Inventory Valuation</div>
    <table class="data-table">
        <thead>
            <tr>
                <th>Department</th>
                <th class="num">SKUs</th>
                <th class="num">Base Units</th>
                <th class="num">Cost Value</th>
                <th class="num">Retail Value</th>
                <th class="num">Est. Profit</th>
                <th class="num">Low / Out</th>
            </tr>
        </thead>
        <tbody>
            @foreach($departmentBreakdown as $dept)
                <tr>
                    <td class="bold">{{ $dept['label'] }}</td>
                    <td class="num">{{ number_format($dept['sku_count']) }}</td>
                    <td class="num">{{ number_format($dept['units_on_hand']) }}</td>
                    <td class="num">{!! $peso($dept['cost_value']) !!}</td>
                    <td class="num">{!! $peso($dept['retail_value']) !!}</td>
                    <td class="num">{!! $peso($dept['potential_profit']) !!}</td>
                    <td class="num">{{ $dept['low_stock_count'] }} / {{ $dept['out_of_stock_count'] }}</td>
                </tr>
            @endforeach
        </tbody>
        <tfoot>
            <tr class="tfoot-row">
                <td>TOTAL</td>
                <td class="num">{{ number_format($summary['total_skus']) }}</td>
                <td class="num">{{ number_format($summary['total_units_on_hand']) }}</td>
                <td class="num">{!! $peso($summary['total_cost_value']) !!}</td>
                <td class="num">{!! $peso($summary['total_retail_value']) !!}</td>
                <td class="num">{!! $peso($summary['potential_gross_profit']) !!}</td>
                <td class="num">{{ $summary['low_stock_count'] }} / {{ $summary['out_of_stock_count'] }}</td>
            </tr>
        </tfoot>
    </table>

    <!-- 4. LOW STOCK & OUT-OF-STOCK REORDER LIST -->
    @if(count($lowStockItems) > 0)
        <div class="section-title">Low Stock &amp; Out-of-Stock Reorder List ({{ count($lowStockItems) }})</div>
        <table class="data-table">
            <thead>
                <tr>
                    <th>SKU</th>
                    <th>Product</th>
                    <th>Mode</th>
                    <th class="num">On Hand</th>
                    <th class="num">Reorder Lvl</th>
                    <th class="num">Deficit</th>
                    <th class="center">Status</th>
                </tr>
            </thead>
            <tbody>
                @foreach($lowStockItems as $item)
                    <tr>
                        <td>{{ $item['sku'] }}</td>
                        <td class="bold">
                            {{ $item['brand_name'] }}
                            @if(!empty($item['dosage_strength']))
                                <span class="muted">{{ $item['dosage_strength'] }}</span>
                            @endif
                        </td>
                        <td>{{ $item['track_batch_expiry'] ? 'FEFO' : 'Simple' }}</td>
                        <td class="num bold">{{ number_format($item['stock_qty']) }} {{ $item['base_uom'] }}</td>
                        <td class="num">{{ number_format($item['reorder_level']) }}</td>
                        <td class="num bold">{{ number_format($item['deficit']) }}</td>
                        <td class="center">
                            @if($item['status'] === 'out_of_stock')
                                <span class="badge-danger">OUT OF STOCK</span>
                            @else
                                <span class="badge-warn">LOW STOCK</span>
                            @endif
                        </td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    <!-- 5. EXPIRING & EXPIRED BATCH WATCHLIST -->
    @if(count($expiringBatches) > 0)
        <div class="section-title">FEFO Batch Expiry Watchlist (&le; {{ $filters['expiry_window'] }} Days &amp; Expired)</div>
        <table class="data-table">
            <thead>
                <tr>
                    <th>Batch No</th>
                    <th>Product</th>
                    <th>Expiry Date</th>
                    <th class="num">Days</th>
                    <th class="num">Rem. Qty</th>
                    <th class="num">Unit Cost</th>
                    <th class="num">At-Risk Value</th>
                    <th class="center">Alert</th>
                </tr>
            </thead>
            <tbody>
                @foreach($expiringBatches as $batch)
                    <tr>
                        <td class="bold">{{ $batch['batch_number'] }}</td>
                        <td>{{ $batch['brand_name'] }} {{ $batch['dosage_strength'] }}</td>
                        <td>{{ $batch['expiry_date'] }}</td>
                        <td class="num">{{ $batch['days_left'] }}d</td>
                        <td class="num">{{ number_format($batch['quantity_remaining']) }} {{ $batch['base_uom'] }}</td>
                        <td class="num">{!! $peso($batch['unit_cost']) !!}</td>
                        <td class="num bold">{!! $peso($batch['at_risk_value']) !!}</td>
                        <td class="center">
                            @if($batch['state'] === 'expired')
                                <span class="badge-danger">EXPIRED</span>
                            @elseif($batch['state'] === 'critical')
                                <span class="badge-danger">CRITICAL</span>
                            @else
                                <span class="badge-warn">NEAR EXPIRY</span>
                            @endif
                        </td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif

    <!-- 6. CURRENT STOCK & VALUATION REGISTER -->
    <div class="section-title">Current Stock &amp; Valuation Register ({{ count($inventoryItems) }} Items)</div>
    <table class="data-table">
        <thead>
            <tr>
                <th>SKU</th>
                <th>Product</th>
                <th>Type</th>
                <th class="num">Qty (Base)</th>
                <th class="num">Avg Cost</th>
                <th class="num">Sell Price</th>
                <th class="num">Cost Value</th>
                <th class="num">Retail Value</th>
                <th class="center">Status</th>
            </tr>
        </thead>
        <tbody>
            @forelse($inventoryItems as $item)
                <tr>
                    <td>{{ $item['sku'] }}</td>
                    <td class="bold">
                        {{ $item['brand_name'] }}
                        @if(!empty($item['dosage_strength']))
                            <span class="muted">{{ $item['dosage_strength'] }}</span>
                        @endif
                    </td>
                    <td>{{ $item['track_batch_expiry'] ? 'FEFO' : 'Simple' }}</td>
                    <td class="num bold">{{ number_format($item['stock_qty']) }} {{ $item['base_uom'] }}</td>
                    <td class="num">{!! $peso($item['avg_unit_cost']) !!}</td>
                    <td class="num">{!! $peso($item['selling_price']) !!}</td>
                    <td class="num">{!! $peso($item['cost_value']) !!}</td>
                    <td class="num bold">{!! $peso($item['retail_value']) !!}</td>
                    <td class="center">
                        @if($item['status'] === 'out_of_stock')
                            <span class="badge-danger">OUT</span>
                        @elseif($item['status'] === 'low_stock')
                            <span class="badge-warn">LOW</span>
                        @else
                            <span class="badge-ok">OK</span>
                        @endif
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="9" class="center muted">No inventory items match the selected filters.</td>
                </tr>
            @endforelse
        </tbody>
    </table>

    <!-- 7. SIGN-OFF -->
    <table class="sign-table">
        <tr>
            <td>
                <div class="muted bold" style="font-size: 7.5px; text-transform: uppercase;">Prepared By:</div>
                <div class="sign-line"></div>
                <div class="bold">{{ $preparedBy }}</div>
                <div class="muted">Inventory / Admin Officer</div>
            </td>
            <td>
                <div class="muted bold" style="font-size: 7.5px; text-transform: uppercase;">Verified By:</div>
                <div class="sign-line"></div>
                <div class="bold">&nbsp;</div>
                <div class="muted">Pharmacist-in-Charge</div>
            </td>
            <td>
                <div class="muted bold" style="font-size: 7.5px; text-transform: uppercase;">Approved By:</div>
                <div class="sign-line"></div>
                <div class="bold">&nbsp;</div>
                <div class="muted">Store Owner / Manager</div>
            </td>
        </tr>
    </table>
</body>
</html>
