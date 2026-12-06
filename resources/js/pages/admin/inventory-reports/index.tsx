import React, { useMemo, useState } from 'react';
import { Head, router } from '@inertiajs/react';
import AdminLayout from '@/layouts/admin-layout';
import { Button, Input, Select, Tabs, Tag } from 'antd';
import {
    AlertOutlined,
    DownloadOutlined,
    FileExcelOutlined,
    FilterOutlined,
    PrinterOutlined,
    ReloadOutlined,
    SearchOutlined,
} from '@ant-design/icons';
import { useBusinessSettings } from '@/hooks/use-business-settings';

interface InventoryFilters {
    department: string;
    category: string;
    tracking_mode: string;
    stock_status: string;
    expiry_window: number;
    search: string;
    date_from: string;
    date_to: string;
}

interface InventorySummary {
    total_skus: number;
    fefo_skus: number;
    simple_skus: number;
    total_units_on_hand: number;
    total_cost_value: number;
    total_retail_value: number;
    potential_gross_profit: number;
    potential_margin_pct: number;
    low_stock_count: number;
    out_of_stock_count: number;
    expiring_soon_count: number;
    expired_batch_count: number;
    at_risk_value: number;
}

interface MovementSummary {
    total_records: number;
    stock_in_units: number;
    sales_out_units: number;
    adjust_out_units: number;
    waste_out_units: number;
    net_change_units: number;
}

interface DepartmentValuationRow {
    department: string;
    label: string;
    sku_count: number;
    units_on_hand: number;
    cost_value: number;
    retail_value: number;
    potential_profit: number;
    low_stock_count: number;
    out_of_stock_count: number;
}

interface InventoryItemRow {
    id: number;
    sku: string;
    brand_name: string;
    generic_name: string | null;
    dosage_strength: string | null;
    product_type: string;
    category: string;
    track_batch_expiry: boolean;
    base_uom: string;
    stock_qty: number;
    reorder_level: number;
    deficit: number;
    avg_unit_cost: number;
    selling_price: number;
    cost_value: number;
    retail_value: number;
    potential_profit: number;
    status: 'in_stock' | 'low_stock' | 'out_of_stock';
    active_batches_count: number;
    nearest_expiry: string | null;
}

interface ExpiringBatchRow {
    id: number;
    batch_number: string;
    product_id: number;
    sku: string;
    brand_name: string;
    generic_name: string | null;
    dosage_strength: string | null;
    base_uom: string;
    expiry_date: string;
    days_left: number;
    quantity_remaining: number;
    unit_cost: number;
    at_risk_value: number;
    supplier_name: string | null;
    state: 'expired' | 'critical' | 'near_expiry';
    status: string;
}

interface RecentMovementRow {
    id: number;
    created_at: string | null;
    sku: string;
    brand_name: string;
    movement_type: string;
    quantity_in_base_units: number;
    balance_after: number;
    reference_id: string | null;
    user_name: string;
    notes: string | null;
}

interface InventoryReportProps {
    filters: InventoryFilters;
    categories: string[];
    summary: InventorySummary;
    movementSummary: MovementSummary;
    departmentBreakdown: DepartmentValuationRow[];
    inventoryItems: InventoryItemRow[];
    lowStockItems: InventoryItemRow[];
    expiringBatches: ExpiringBatchRow[];
    recentMovements: RecentMovementRow[];
    generatedAt: string;
}

const peso = (amount: number) =>
    `₱${Number(amount || 0).toLocaleString('en-PH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;

const deptLabel = (dept: string) => {
    if (dept === 'medicine') return 'Medicine';
    if (dept === 'medical_supply') return 'Medical Supply';
    return 'Grocery';
};

export default function AdminInventoryReports({
    filters,
    categories,
    summary,
    movementSummary,
    departmentBreakdown,
    inventoryItems,
    lowStockItems,
    expiringBatches,
    recentMovements,
    generatedAt,
}: InventoryReportProps) {
    const {
        businessName,
        businessTagline,
        businessAddress,
        fdaLtoNumber,
        tinNumber,
    } = useBusinessSettings();

    const [department, setDepartment] = useState(filters.department || 'all');
    const [category, setCategory] = useState(filters.category || 'all');
    const [trackingMode, setTrackingMode] = useState(
        filters.tracking_mode || 'all',
    );
    const [stockStatus, setStockStatus] = useState(
        filters.stock_status || 'all',
    );
    const [expiryWindow, setExpiryWindow] = useState<number>(
        filters.expiry_window || 90,
    );
    const [search, setSearch] = useState(filters.search || '');
    const [dateFrom, setDateFrom] = useState(filters.date_from);
    const [dateTo, setDateTo] = useState(filters.date_to);
    const [isFiltering, setIsFiltering] = useState(false);

    const buildQueryParams = (overrides?: Partial<InventoryFilters>) => {
        const merged = {
            department,
            category,
            tracking_mode: trackingMode,
            stock_status: stockStatus,
            expiry_window: expiryWindow,
            search: search.trim(),
            date_from: dateFrom,
            date_to: dateTo,
            ...overrides,
        };

        return {
            department: merged.department,
            category: merged.category,
            tracking_mode: merged.tracking_mode,
            stock_status: merged.stock_status,
            expiry_window: String(merged.expiry_window),
            search: merged.search,
            date_from: merged.date_from,
            date_to: merged.date_to,
        };
    };

    const applyFilters = (overrides?: Partial<InventoryFilters>) => {
        setIsFiltering(true);
        router.get('/admin/inventory-reports', buildQueryParams(overrides), {
            preserveState: true,
            preserveScroll: true,
            onFinish: () => setIsFiltering(false),
        });
    };

    const handleResetFilters = () => {
        const today = new Date();
        const from = new Date(today);
        from.setDate(today.getDate() - 29);
        const fmt = (d: Date) =>
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

        const nextFrom = fmt(from);
        const nextTo = fmt(today);

        setDepartment('all');
        setCategory('all');
        setTrackingMode('all');
        setStockStatus('all');
        setExpiryWindow(90);
        setSearch('');
        setDateFrom(nextFrom);
        setDateTo(nextTo);

        applyFilters({
            department: 'all',
            category: 'all',
            tracking_mode: 'all',
            stock_status: 'all',
            expiry_window: 90,
            search: '',
            date_from: nextFrom,
            date_to: nextTo,
        });
    };

    const buildPdfUrl = (download: boolean) => {
        const params = new URLSearchParams({
            ...buildQueryParams(),
            download: download ? '1' : '0',
        });
        return `/admin/inventory-reports/pdf?${params.toString()}`;
    };

    const handleOpenPrintPdf = () => {
        window.open(buildPdfUrl(false), '_blank', 'noopener,noreferrer');
    };

    const handleDownloadPdf = () => {
        window.location.href = buildPdfUrl(true);
    };

    const handleExportCsv = () => {
        const esc = (val: string | number | null | undefined) => {
            const s = String(val ?? '');
            if (s.includes(',') || s.includes('"') || s.includes('\n')) {
                return `"${s.replace(/"/g, '""')}"`;
            }
            return s;
        };

        const rows: (string | number)[][] = [
            [`${businessName} — INVENTORY VALUATION & STOCK REPORT`],
            ['Generated At', generatedAt],
            ['Department', filters.department],
            ['Tracking Mode', filters.tracking_mode],
            ['Stock Status', filters.stock_status],
            ['Expiry Window (Days)', filters.expiry_window],
            [],
            ['EXECUTIVE SUMMARY'],
            ['Total Active SKUs', summary.total_skus],
            ['Total Base Units On Hand', summary.total_units_on_hand],
            [
                'Total Inventory Cost Value (PHP)',
                summary.total_cost_value.toFixed(2),
            ],
            [
                'Estimated Retail Value (PHP)',
                summary.total_retail_value.toFixed(2),
            ],
            [
                'Potential Gross Profit (PHP)',
                summary.potential_gross_profit.toFixed(2),
            ],
            ['Potential Margin (%)', summary.potential_margin_pct.toFixed(2)],
            ['Low Stock Items', summary.low_stock_count],
            ['Out of Stock Items', summary.out_of_stock_count],
            ['Expiring Soon Batches', summary.expiring_soon_count],
            ['Expired Batches (With Stock)', summary.expired_batch_count],
            ['At-Risk Batch Value (PHP)', summary.at_risk_value.toFixed(2)],
            [],
            ['CURRENT STOCK & VALUATION LEDGER'],
            [
                'SKU',
                'Product Name',
                'Strength',
                'Department',
                'Category',
                'Tracking Mode',
                'On Hand (Base)',
                'Base UOM',
                'Reorder Level',
                'Status',
                'Avg Unit Cost',
                'Selling Price',
                'Cost Value',
                'Retail Value',
                'Potential Profit',
            ],
            ...inventoryItems.map((item) => [
                item.sku,
                item.brand_name,
                item.dosage_strength || '',
                deptLabel(item.product_type),
                item.category,
                item.track_batch_expiry ? 'FEFO' : 'Simple',
                item.stock_qty,
                item.base_uom,
                item.reorder_level,
                item.status.toUpperCase(),
                item.avg_unit_cost.toFixed(2),
                item.selling_price.toFixed(2),
                item.cost_value.toFixed(2),
                item.retail_value.toFixed(2),
                item.potential_profit.toFixed(2),
            ]),
            [],
            ['EXPIRING & EXPIRED BATCH WATCHLIST'],
            [
                'Batch No',
                'SKU',
                'Product',
                'Expiry Date',
                'Days Left',
                'Qty Remaining',
                'Base UOM',
                'Unit Cost',
                'At-Risk Value',
                'Alert State',
            ],
            ...expiringBatches.map((b) => [
                b.batch_number,
                b.sku,
                b.brand_name,
                b.expiry_date,
                b.days_left,
                b.quantity_remaining,
                b.base_uom,
                b.unit_cost.toFixed(2),
                b.at_risk_value.toFixed(2),
                b.state.toUpperCase(),
            ]),
        ];

        const csv = rows.map((r) => r.map(esc).join(',')).join('\r\n');
        const blob = new Blob([`\uFEFF${csv}`], {
            type: 'text/csv;charset=utf-8;',
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `inventory-report_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    const regulatoryLine = useMemo(
        () =>
            [
                tinNumber ? `TIN: ${tinNumber}` : null,
                fdaLtoNumber ? `FDA LTO No: ${fdaLtoNumber}` : null,
            ]
                .filter(Boolean)
                .join(' • '),
        [fdaLtoNumber, tinNumber],
    );

    return (
        <AdminLayout
            breadcrumbs={[
                {
                    title: 'Operations & Reports',
                    href: '/admin/inventory-reports',
                },
                {
                    title: 'Inventory Reports',
                    href: '/admin/inventory-reports',
                },
            ]}
        >
            <Head title="Inventory Reports" />

            <div className="space-y-5">
                {/* Page Header & Actions */}
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="m-0 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                                Inventory Valuation &amp; Stock Reports
                            </h1>
                            <Tag
                                color="emerald"
                                className="m-0 text-[10px] font-bold uppercase"
                            >
                                Live Stock
                            </Tag>
                        </div>
                        <p className="m-0 mt-0.5 text-xs text-slate-500 sm:text-sm">
                            Track current inventory cost &amp; retail valuation,
                            low-stock reorder lists, FEFO batch expiries, and
                            stock movements with A4 PDF &amp; CSV export.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            icon={<FileExcelOutlined />}
                            onClick={handleExportCsv}
                            className="font-semibold"
                        >
                            Export CSV
                        </Button>
                        <Button
                            icon={<DownloadOutlined />}
                            onClick={handleDownloadPdf}
                            className="font-semibold"
                        >
                            Download PDF
                        </Button>
                        <Button
                            type="primary"
                            icon={<PrinterOutlined />}
                            onClick={handleOpenPrintPdf}
                            className="bg-emerald-600 font-bold hover:bg-emerald-500"
                        >
                            Print / Preview A4 PDF
                        </Button>
                    </div>
                </div>

                {/* Filter Controls */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
                        <div className="lg:col-span-3">
                            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                                Search SKU / Product
                            </label>
                            <Input
                                allowClear
                                prefix={
                                    <SearchOutlined className="text-slate-400" />
                                }
                                placeholder="SKU, brand, generic..."
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                onPressEnter={() => applyFilters()}
                            />
                        </div>

                        <div className="lg:col-span-2">
                            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                                Department
                            </label>
                            <Select
                                value={department}
                                onChange={(val) => {
                                    setDepartment(val);
                                    applyFilters({ department: val });
                                }}
                                className="w-full"
                                options={[
                                    { value: 'all', label: 'All Departments' },
                                    { value: 'medicine', label: 'Medicines' },
                                    { value: 'grocery', label: 'Grocery' },
                                    {
                                        value: 'medical_supply',
                                        label: 'Medical Supply',
                                    },
                                ]}
                            />
                        </div>

                        <div className="lg:col-span-2">
                            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                                Tracking Mode
                            </label>
                            <Select
                                value={trackingMode}
                                onChange={(val) => {
                                    setTrackingMode(val);
                                    applyFilters({ tracking_mode: val });
                                }}
                                className="w-full"
                                options={[
                                    { value: 'all', label: 'All Modes' },
                                    { value: 'fefo', label: 'FEFO Batches' },
                                    { value: 'simple', label: 'Simple Stock' },
                                ]}
                            />
                        </div>

                        <div className="lg:col-span-2">
                            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                                Stock Status
                            </label>
                            <Select
                                value={stockStatus}
                                onChange={(val) => {
                                    setStockStatus(val);
                                    applyFilters({ stock_status: val });
                                }}
                                className="w-full"
                                options={[
                                    { value: 'all', label: 'All Statuses' },
                                    { value: 'in_stock', label: 'In Stock' },
                                    { value: 'low_stock', label: 'Low Stock' },
                                    {
                                        value: 'out_of_stock',
                                        label: 'Out of Stock',
                                    },
                                ]}
                            />
                        </div>

                        <div className="lg:col-span-1">
                            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                                Expiry
                            </label>
                            <Select
                                value={expiryWindow}
                                onChange={(val) => {
                                    setExpiryWindow(val);
                                    applyFilters({ expiry_window: val });
                                }}
                                className="w-full"
                                options={[
                                    { value: 30, label: '30d' },
                                    { value: 60, label: '60d' },
                                    { value: 90, label: '90d' },
                                    { value: 180, label: '180d' },
                                ]}
                            />
                        </div>

                        <div className="flex items-end gap-1.5 lg:col-span-2">
                            <Button
                                type="primary"
                                icon={<FilterOutlined />}
                                loading={isFiltering}
                                onClick={() => applyFilters()}
                                className="flex-1 bg-slate-900 font-semibold hover:bg-slate-800"
                            >
                                Apply
                            </Button>
                            <Button
                                icon={<ReloadOutlined />}
                                onClick={handleResetFilters}
                                title="Reset filters"
                            />
                        </div>
                    </div>

                    {categories.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs">
                            <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-500">
                                    Category:
                                </span>
                                <Select
                                    size="small"
                                    value={category}
                                    onChange={(val) => {
                                        setCategory(val);
                                        applyFilters({ category: val });
                                    }}
                                    className="w-44"
                                    options={[
                                        {
                                            value: 'all',
                                            label: 'All Categories',
                                        },
                                        ...categories.map((c) => ({
                                            value: c,
                                            label: c,
                                        })),
                                    ]}
                                />
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-500">
                                    Movements:
                                </span>
                                <input
                                    type="date"
                                    value={dateFrom}
                                    onChange={(e) =>
                                        setDateFrom(e.target.value)
                                    }
                                    className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-700"
                                />
                                <span className="text-slate-400">to</span>
                                <input
                                    type="date"
                                    value={dateTo}
                                    onChange={(e) => setDateTo(e.target.value)}
                                    className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-700"
                                />
                            </div>
                        </div>
                    )}
                </div>

                {/* Printable Report Card Container */}
                <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7">
                    {/* Letterhead */}
                    <div className="flex flex-col gap-3 border-b-2 border-slate-900 pb-4 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                            <h2 className="m-0 text-lg font-extrabold tracking-wide text-slate-900 uppercase sm:text-xl">
                                {businessName}
                            </h2>
                            {businessTagline && (
                                <p className="m-0 text-xs font-medium text-slate-600">
                                    {businessTagline}
                                </p>
                            )}
                            {regulatoryLine && (
                                <p className="m-0 text-[11px] text-slate-500">
                                    {regulatoryLine}
                                </p>
                            )}
                            {businessAddress && (
                                <p className="m-0 text-[11px] text-slate-500">
                                    {businessAddress}
                                </p>
                            )}
                        </div>
                        <div className="sm:text-right">
                            <span className="inline-block rounded bg-slate-900 px-3 py-1 text-xs font-bold tracking-wider text-white uppercase">
                                Inventory Valuation &amp; Stock Report
                            </span>
                            <p className="m-0 mt-1.5 text-xs text-slate-600">
                                Generated:{' '}
                                <strong className="text-slate-900">
                                    {generatedAt}
                                </strong>
                            </p>
                        </div>
                    </div>

                    {/* KPI Cards */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                            <p className="m-0 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                                Inventory Cost Value
                            </p>
                            <p className="m-0 mt-1 font-mono text-xl font-extrabold text-slate-900">
                                {peso(summary.total_cost_value)}
                            </p>
                            <p className="m-0 mt-1 text-[11px] text-slate-500">
                                {summary.total_skus.toLocaleString()} SKUs •{' '}
                                {summary.total_units_on_hand.toLocaleString()}{' '}
                                base units
                            </p>
                        </div>

                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                            <p className="m-0 text-[11px] font-bold tracking-wider text-emerald-700 uppercase">
                                Est. Retail Value
                            </p>
                            <p className="m-0 mt-1 font-mono text-xl font-extrabold text-emerald-900">
                                {peso(summary.total_retail_value)}
                            </p>
                            <p className="m-0 mt-1 text-[11px] text-emerald-700">
                                Est. Profit:{' '}
                                {peso(summary.potential_gross_profit)} (
                                {summary.potential_margin_pct.toFixed(1)}%)
                            </p>
                        </div>

                        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                            <p className="m-0 text-[11px] font-bold tracking-wider text-amber-800 uppercase">
                                Low / Out of Stock
                            </p>
                            <p className="m-0 mt-1 font-mono text-xl font-extrabold text-amber-900">
                                {summary.low_stock_count} /{' '}
                                {summary.out_of_stock_count}
                            </p>
                            <p className="m-0 mt-1 text-[11px] text-amber-700">
                                {summary.low_stock_count} low stock •{' '}
                                {summary.out_of_stock_count} out of stock
                            </p>
                        </div>

                        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4">
                            <p className="m-0 text-[11px] font-bold tracking-wider text-rose-800 uppercase">
                                Expiry Watch (&le; {filters.expiry_window}d)
                            </p>
                            <p className="m-0 mt-1 font-mono text-xl font-extrabold text-rose-900">
                                {summary.expiring_soon_count +
                                    summary.expired_batch_count}{' '}
                                Lots
                            </p>
                            <p className="m-0 mt-1 text-[11px] text-rose-700">
                                {summary.expired_batch_count} expired • At-risk:{' '}
                                {peso(summary.at_risk_value)}
                            </p>
                        </div>
                    </div>

                    {/* Department Valuation Summary Table */}
                    <div>
                        <h3 className="m-0 mb-2 text-xs font-bold tracking-wider text-slate-700 uppercase">
                            Department Inventory Valuation
                        </h3>
                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <table className="w-full border-collapse text-left text-xs">
                                <thead>
                                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                                        <th className="px-3 py-2">
                                            Department
                                        </th>
                                        <th className="px-3 py-2 text-right">
                                            SKUs
                                        </th>
                                        <th className="px-3 py-2 text-right">
                                            Base Units
                                        </th>
                                        <th className="px-3 py-2 text-right">
                                            Cost Value
                                        </th>
                                        <th className="px-3 py-2 text-right">
                                            Retail Value
                                        </th>
                                        <th className="px-3 py-2 text-right">
                                            Est. Profit
                                        </th>
                                        <th className="px-3 py-2 text-right">
                                            Low / Out
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {departmentBreakdown.map((dept) => (
                                        <tr
                                            key={dept.department}
                                            className="hover:bg-slate-50/70"
                                        >
                                            <td className="px-3 py-2 font-bold text-slate-900">
                                                {dept.label}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono">
                                                {dept.sku_count.toLocaleString()}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono">
                                                {dept.units_on_hand.toLocaleString()}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono">
                                                {peso(dept.cost_value)}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700">
                                                {peso(dept.retail_value)}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono">
                                                {peso(dept.potential_profit)}
                                            </td>
                                            <td className="px-3 py-2 text-right font-mono">
                                                <span className="text-amber-700">
                                                    {dept.low_stock_count}
                                                </span>
                                                {' / '}
                                                <span className="text-rose-700">
                                                    {dept.out_of_stock_count}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Tabbed Detail Ledgers */}
                    <Tabs
                        defaultActiveKey="valuation"
                        items={[
                            {
                                key: 'valuation',
                                label: `Stock Valuation (${inventoryItems.length})`,
                                children: (
                                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                                        <table className="w-full border-collapse text-left text-xs">
                                            <thead>
                                                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                                                    <th className="px-3 py-2">
                                                        SKU
                                                    </th>
                                                    <th className="px-3 py-2">
                                                        Product
                                                    </th>
                                                    <th className="px-3 py-2">
                                                        Mode
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        On Hand
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        Avg Cost
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        Sell Price
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        Cost Value
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        Retail Value
                                                    </th>
                                                    <th className="px-3 py-2 text-center">
                                                        Status
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {inventoryItems.length === 0 ? (
                                                    <tr>
                                                        <td
                                                            colSpan={9}
                                                            className="px-4 py-8 text-center text-slate-400"
                                                        >
                                                            No inventory items
                                                            match the selected
                                                            filters.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    inventoryItems.map(
                                                        (item) => (
                                                            <tr
                                                                key={item.id}
                                                                className="hover:bg-slate-50/70"
                                                            >
                                                                <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                                                                    {item.sku}
                                                                </td>
                                                                <td className="px-3 py-2">
                                                                    <div className="font-bold text-slate-900">
                                                                        {
                                                                            item.brand_name
                                                                        }
                                                                        {item.dosage_strength
                                                                            ? ` ${item.dosage_strength}`
                                                                            : ''}
                                                                    </div>
                                                                    <div className="text-[11px] text-slate-500">
                                                                        {item.generic_name
                                                                            ? `${item.generic_name} • `
                                                                            : ''}
                                                                        {
                                                                            item.category
                                                                        }
                                                                    </div>
                                                                </td>
                                                                <td className="px-3 py-2">
                                                                    <Tag
                                                                        color={
                                                                            item.track_batch_expiry
                                                                                ? 'blue'
                                                                                : 'default'
                                                                        }
                                                                        className="m-0 text-[10px]"
                                                                    >
                                                                        {item.track_batch_expiry
                                                                            ? 'FEFO'
                                                                            : 'Simple'}
                                                                    </Tag>
                                                                </td>
                                                                <td className="px-3 py-2 text-right font-mono font-bold">
                                                                    {item.stock_qty.toLocaleString()}{' '}
                                                                    {
                                                                        item.base_uom
                                                                    }
                                                                </td>
                                                                <td className="px-3 py-2 text-right font-mono">
                                                                    {peso(
                                                                        item.avg_unit_cost,
                                                                    )}
                                                                </td>
                                                                <td className="px-3 py-2 text-right font-mono">
                                                                    {peso(
                                                                        item.selling_price,
                                                                    )}
                                                                </td>
                                                                <td className="px-3 py-2 text-right font-mono">
                                                                    {peso(
                                                                        item.cost_value,
                                                                    )}
                                                                </td>
                                                                <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700">
                                                                    {peso(
                                                                        item.retail_value,
                                                                    )}
                                                                </td>
                                                                <td className="px-3 py-2 text-center">
                                                                    {item.status ===
                                                                    'out_of_stock' ? (
                                                                        <Tag
                                                                            color="error"
                                                                            className="m-0 text-[10px] font-bold"
                                                                        >
                                                                            OUT
                                                                        </Tag>
                                                                    ) : item.status ===
                                                                      'low_stock' ? (
                                                                        <Tag
                                                                            color="warning"
                                                                            className="m-0 text-[10px] font-bold"
                                                                        >
                                                                            LOW
                                                                        </Tag>
                                                                    ) : (
                                                                        <Tag
                                                                            color="success"
                                                                            className="m-0 text-[10px] font-bold"
                                                                        >
                                                                            OK
                                                                        </Tag>
                                                                    )}
                                                                </td>
                                                            </tr>
                                                        ),
                                                    )
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                ),
                            },
                            {
                                key: 'reorder',
                                label: (
                                    <span>
                                        <AlertOutlined className="mr-1 text-amber-600" />
                                        Low / Out of Stock (
                                        {lowStockItems.length})
                                    </span>
                                ),
                                children: (
                                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                                        <table className="w-full border-collapse text-left text-xs">
                                            <thead>
                                                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                                                    <th className="px-3 py-2">
                                                        SKU
                                                    </th>
                                                    <th className="px-3 py-2">
                                                        Product
                                                    </th>
                                                    <th className="px-3 py-2">
                                                        Department
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        On Hand
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        Reorder Level
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        Deficit
                                                    </th>
                                                    <th className="px-3 py-2 text-center">
                                                        Status
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {lowStockItems.length === 0 ? (
                                                    <tr>
                                                        <td
                                                            colSpan={7}
                                                            className="px-4 py-8 text-center text-emerald-700"
                                                        >
                                                            All filtered
                                                            products are above
                                                            their reorder
                                                            levels.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    lowStockItems.map(
                                                        (item) => (
                                                            <tr
                                                                key={item.id}
                                                                className="hover:bg-slate-50/70"
                                                            >
                                                                <td className="px-3 py-2 font-mono text-[11px]">
                                                                    {item.sku}
                                                                </td>
                                                                <td className="px-3 py-2 font-bold text-slate-900">
                                                                    {
                                                                        item.brand_name
                                                                    }
                                                                    {item.dosage_strength
                                                                        ? ` ${item.dosage_strength}`
                                                                        : ''}
                                                                </td>
                                                                <td className="px-3 py-2 text-slate-600">
                                                                    {deptLabel(
                                                                        item.product_type,
                                                                    )}
                                                                </td>
                                                                <td className="px-3 py-2 text-right font-mono font-bold">
                                                                    {item.stock_qty.toLocaleString()}{' '}
                                                                    {
                                                                        item.base_uom
                                                                    }
                                                                </td>
                                                                <td className="px-3 py-2 text-right font-mono">
                                                                    {item.reorder_level.toLocaleString()}
                                                                </td>
                                                                <td className="px-3 py-2 text-right font-mono font-bold text-rose-700">
                                                                    {item.deficit.toLocaleString()}{' '}
                                                                    {
                                                                        item.base_uom
                                                                    }
                                                                </td>
                                                                <td className="px-3 py-2 text-center">
                                                                    <Tag
                                                                        color={
                                                                            item.status ===
                                                                            'out_of_stock'
                                                                                ? 'error'
                                                                                : 'warning'
                                                                        }
                                                                        className="m-0 text-[10px] font-bold uppercase"
                                                                    >
                                                                        {item.status ===
                                                                        'out_of_stock'
                                                                            ? 'Out of Stock'
                                                                            : 'Low Stock'}
                                                                    </Tag>
                                                                </td>
                                                            </tr>
                                                        ),
                                                    )
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                ),
                            },
                            {
                                key: 'expiry',
                                label: `Expiry Watchlist (${expiringBatches.length})`,
                                children: (
                                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                                        <table className="w-full border-collapse text-left text-xs">
                                            <thead>
                                                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                                                    <th className="px-3 py-2">
                                                        Batch No
                                                    </th>
                                                    <th className="px-3 py-2">
                                                        Product
                                                    </th>
                                                    <th className="px-3 py-2">
                                                        Expiry Date
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        Days
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        Rem. Qty
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        Unit Cost
                                                    </th>
                                                    <th className="px-3 py-2 text-right">
                                                        At-Risk Value
                                                    </th>
                                                    <th className="px-3 py-2 text-center">
                                                        Alert
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {expiringBatches.length ===
                                                0 ? (
                                                    <tr>
                                                        <td
                                                            colSpan={8}
                                                            className="px-4 py-8 text-center text-emerald-700"
                                                        >
                                                            No FEFO batches
                                                            expiring within{' '}
                                                            {
                                                                filters.expiry_window
                                                            }{' '}
                                                            days.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    expiringBatches.map((b) => (
                                                        <tr
                                                            key={b.id}
                                                            className="hover:bg-slate-50/70"
                                                        >
                                                            <td className="px-3 py-2 font-mono font-bold text-slate-900">
                                                                {b.batch_number}
                                                            </td>
                                                            <td className="px-3 py-2">
                                                                <span className="font-bold text-slate-900">
                                                                    {
                                                                        b.brand_name
                                                                    }
                                                                </span>
                                                                {b.dosage_strength
                                                                    ? ` ${b.dosage_strength}`
                                                                    : ''}
                                                            </td>
                                                            <td className="px-3 py-2 font-mono">
                                                                {b.expiry_date}
                                                            </td>
                                                            <td className="px-3 py-2 text-right font-mono font-bold">
                                                                {b.days_left}d
                                                            </td>
                                                            <td className="px-3 py-2 text-right font-mono">
                                                                {b.quantity_remaining.toLocaleString()}{' '}
                                                                {b.base_uom}
                                                            </td>
                                                            <td className="px-3 py-2 text-right font-mono">
                                                                {peso(
                                                                    b.unit_cost,
                                                                )}
                                                            </td>
                                                            <td className="px-3 py-2 text-right font-mono font-bold text-rose-700">
                                                                {peso(
                                                                    b.at_risk_value,
                                                                )}
                                                            </td>
                                                            <td className="px-3 py-2 text-center">
                                                                <Tag
                                                                    color={
                                                                        b.state ===
                                                                        'expired'
                                                                            ? 'error'
                                                                            : b.state ===
                                                                                'critical'
                                                                              ? 'volcano'
                                                                              : 'warning'
                                                                    }
                                                                    className="m-0 text-[10px] font-bold uppercase"
                                                                >
                                                                    {b.state ===
                                                                    'expired'
                                                                        ? 'Expired'
                                                                        : b.state ===
                                                                            'critical'
                                                                          ? 'Critical'
                                                                          : 'Near Expiry'}
                                                                </Tag>
                                                            </td>
                                                        </tr>
                                                    ))
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                ),
                            },
                            {
                                key: 'movements',
                                label: `Stock Movements (${movementSummary.total_records})`,
                                children: (
                                    <div className="space-y-3">
                                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                                                <p className="m-0 text-[10px] font-bold text-emerald-700 uppercase">
                                                    Stock In
                                                </p>
                                                <p className="m-0 mt-0.5 font-mono text-base font-extrabold text-emerald-900">
                                                    +
                                                    {movementSummary.stock_in_units.toLocaleString()}
                                                </p>
                                            </div>
                                            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
                                                <p className="m-0 text-[10px] font-bold text-blue-700 uppercase">
                                                    Sales Out
                                                </p>
                                                <p className="m-0 mt-0.5 font-mono text-base font-extrabold text-blue-900">
                                                    -
                                                    {movementSummary.sales_out_units.toLocaleString()}
                                                </p>
                                            </div>
                                            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                                                <p className="m-0 text-[10px] font-bold text-amber-700 uppercase">
                                                    Adjust Out
                                                </p>
                                                <p className="m-0 mt-0.5 font-mono text-base font-extrabold text-amber-900">
                                                    -
                                                    {movementSummary.adjust_out_units.toLocaleString()}
                                                </p>
                                            </div>
                                            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3">
                                                <p className="m-0 text-[10px] font-bold text-rose-700 uppercase">
                                                    Waste / Exp
                                                </p>
                                                <p className="m-0 mt-0.5 font-mono text-base font-extrabold text-rose-900">
                                                    -
                                                    {movementSummary.waste_out_units.toLocaleString()}
                                                </p>
                                            </div>
                                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                                                <p className="m-0 text-[10px] font-bold text-slate-600 uppercase">
                                                    Net Change
                                                </p>
                                                <p className="m-0 mt-0.5 font-mono text-base font-extrabold text-slate-900">
                                                    {movementSummary.net_change_units >=
                                                    0
                                                        ? '+'
                                                        : ''}
                                                    {movementSummary.net_change_units.toLocaleString()}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                                            <table className="w-full border-collapse text-left text-xs">
                                                <thead>
                                                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                                                        <th className="px-3 py-2">
                                                            Date
                                                        </th>
                                                        <th className="px-3 py-2">
                                                            Product
                                                        </th>
                                                        <th className="px-3 py-2">
                                                            Type
                                                        </th>
                                                        <th className="px-3 py-2 text-right">
                                                            Base Qty
                                                        </th>
                                                        <th className="px-3 py-2 text-right">
                                                            Balance
                                                        </th>
                                                        <th className="px-3 py-2">
                                                            Ref / Staff
                                                        </th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100">
                                                    {recentMovements.length ===
                                                    0 ? (
                                                        <tr>
                                                            <td
                                                                colSpan={6}
                                                                className="px-4 py-8 text-center text-slate-400"
                                                            >
                                                                No stock
                                                                movements
                                                                recorded in{' '}
                                                                {
                                                                    filters.date_from
                                                                }{' '}
                                                                to{' '}
                                                                {
                                                                    filters.date_to
                                                                }
                                                                .
                                                            </td>
                                                        </tr>
                                                    ) : (
                                                        recentMovements.map(
                                                            (mv) => (
                                                                <tr
                                                                    key={mv.id}
                                                                    className="hover:bg-slate-50/70"
                                                                >
                                                                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                                                                        {mv.created_at
                                                                            ? new Date(
                                                                                  mv.created_at,
                                                                              ).toLocaleString(
                                                                                  'en-US',
                                                                                  {
                                                                                      dateStyle:
                                                                                          'short',
                                                                                      timeStyle:
                                                                                          'short',
                                                                                  },
                                                                              )
                                                                            : '-'}
                                                                    </td>
                                                                    <td className="px-3 py-2 font-bold text-slate-900">
                                                                        {
                                                                            mv.brand_name
                                                                        }{' '}
                                                                        <span className="font-mono text-[10px] font-normal text-slate-400">
                                                                            (
                                                                            {
                                                                                mv.sku
                                                                            }
                                                                            )
                                                                        </span>
                                                                    </td>
                                                                    <td className="px-3 py-2 capitalize">
                                                                        {mv.movement_type.replace(
                                                                            /_/g,
                                                                            ' ',
                                                                        )}
                                                                    </td>
                                                                    <td
                                                                        className={`px-3 py-2 text-right font-mono font-bold ${
                                                                            mv.quantity_in_base_units >=
                                                                            0
                                                                                ? 'text-emerald-700'
                                                                                : 'text-rose-700'
                                                                        }`}
                                                                    >
                                                                        {mv.quantity_in_base_units >=
                                                                        0
                                                                            ? '+'
                                                                            : ''}
                                                                        {mv.quantity_in_base_units.toLocaleString()}
                                                                    </td>
                                                                    <td className="px-3 py-2 text-right font-mono">
                                                                        {mv.balance_after.toLocaleString()}
                                                                    </td>
                                                                    <td className="px-3 py-2 text-[11px] text-slate-600">
                                                                        {mv.reference_id ||
                                                                            '-'}{' '}
                                                                        •{' '}
                                                                        {
                                                                            mv.user_name
                                                                        }
                                                                    </td>
                                                                </tr>
                                                            ),
                                                        )
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                ),
                            },
                        ]}
                    />
                </div>
            </div>
        </AdminLayout>
    );
}
