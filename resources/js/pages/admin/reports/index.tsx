import React, { useMemo, useState } from 'react';
import { Head, router, usePage } from '@inertiajs/react';
import AdminLayout from '@/layouts/admin-layout';
import {
    Button,
    Card,
    Input,
    Modal,
    Select,
    Switch,
    Tag,
    Tooltip,
} from 'antd';
import {
    CalendarOutlined,
    DownloadOutlined,
    FilePdfOutlined,
    FileTextOutlined,
    FilterOutlined,
    PrinterOutlined,
    ReloadOutlined,
    SearchOutlined,
} from '@ant-design/icons';
import PosReceiptSlip from '@/components/pos-receipt-slip';
import { useBusinessSettings } from '@/hooks/use-business-settings';
import type { Transaction } from '@/types/pharmacy';

interface SalesSummary {
    tx_count: number;
    cancelled_count: number;
    cancelled_amount: number;
    items_dispensed: number;
    average_basket: number;
    first_invoice: string | null;
    last_invoice: string | null;
    gross_sales: number;
    vatable_sales: number;
    vat_exempt_sales: number;
    zero_rated_sales: number;
    vat_amount: number;
    vat_relief_amount: number;
    discount_amount: number;
    statutory_discount_amount: number;
    promo_discount_amount: number;
    net_sales: number;
    net_revenue_ex_vat: number;
    estimated_cogs: number;
    gross_profit: number;
    gross_margin_pct: number;
}

interface PaymentBreakdownRow {
    method: string;
    label: string;
    tx_count: number;
    gross_sales: number;
    deductions: number;
    net_sales: number;
    share_pct: number;
}

interface DepartmentBreakdownRow {
    department: string;
    label: string;
    line_count: number;
    units_sold: number;
    gross_sales: number;
    net_sales: number;
    estimated_cogs: number;
    gross_profit: number;
    share_pct: number;
}

interface DailyBreakdownRow {
    date: string;
    first_invoice: string;
    last_invoice: string;
    tx_count: number;
    gross_sales: number;
    vatable_sales: number;
    vat_exempt_sales: number;
    vat_amount: number;
    vat_relief_amount: number;
    discount_amount: number;
    net_sales: number;
    estimated_cogs: number;
    gross_profit: number;
}

interface TopProductRow {
    product_id: number;
    sku: string;
    name: string;
    product_type: 'medicine' | 'grocery' | 'medical_supply';
    tx_lines: number;
    qty_sold: number;
    base_units_sold: number;
    gross_sales: number;
    net_sales: number;
    estimated_cogs: number;
    gross_profit: number;
}

interface CashierOption {
    id: number;
    name: string;
    role: string;
}

interface SalesReportProps {
    filters: {
        date_from: string;
        date_to: string;
        cashier_id: string;
        payment_method: string;
    };
    cashiers: CashierOption[];
    summary: SalesSummary;
    paymentBreakdown: PaymentBreakdownRow[];
    departmentBreakdown: DepartmentBreakdownRow[];
    dailyBreakdown: DailyBreakdownRow[];
    topProducts: TopProductRow[];
    transactions: Transaction[];
    generatedAt: string;
}

const peso = (value: number | string | null | undefined): string => {
    const num = Number(value || 0);
    return `₱${num.toLocaleString('en-PH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
};

const formatDateReadable = (ymd: string): string => {
    if (!ymd) return '';
    const [y, m, d] = ymd.split('-').map(Number);
    if (!y || !m || !d) return ymd;
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
    });
};

const toLocalYmd = (date: Date): string => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

const departmentLabel = (type: string): string => {
    if (type === 'medicine') return 'Pharmacy';
    if (type === 'medical_supply') return 'Med Supply';
    return 'Grocery';
};

export default function AdminReportsIndex({
    filters,
    cashiers,
    summary,
    paymentBreakdown,
    departmentBreakdown,
    dailyBreakdown,
    topProducts,
    transactions,
    generatedAt,
}: SalesReportProps) {
    const { auth } = usePage().props as unknown as {
        auth?: { user?: { name?: string; role?: string } };
    };
    const {
        businessName,
        businessTagline,
        businessAddress,
        fdaLtoNumber,
        tinNumber,
        receiptTitle,
    } = useBusinessSettings();

    const [dateFrom, setDateFrom] = useState<string>(filters.date_from);
    const [dateTo, setDateTo] = useState<string>(filters.date_to);
    const [cashierId, setCashierId] = useState<string>(filters.cashier_id || 'all');
    const [paymentMethod, setPaymentMethod] = useState<string>(filters.payment_method || 'all');
    const [includeInvoicesOnPrint, setIncludeInvoicesOnPrint] = useState<boolean>(true);
    const [invoiceSearch, setInvoiceSearch] = useState<string>('');
    const [selectedReceiptTx, setSelectedReceiptTx] = useState<Transaction | null>(null);
    const [isFiltering, setIsFiltering] = useState<boolean>(false);

    const applyReportFilters = (next: {
        date_from: string;
        date_to: string;
        cashier_id: string;
        payment_method: string;
    }) => {
        setIsFiltering(true);
        router.get('/admin/reports', next, {
            preserveState: true,
            preserveScroll: true,
            onFinish: () => setIsFiltering(false),
        });
    };

    const handlePreset = (preset: 'today' | 'yesterday' | 'last7' | 'thisMonth' | 'lastMonth') => {
        const now = new Date();
        let start = new Date(now);
        let end = new Date(now);

        if (preset === 'yesterday') {
            start.setDate(now.getDate() - 1);
            end.setDate(now.getDate() - 1);
        } else if (preset === 'last7') {
            start.setDate(now.getDate() - 6);
        } else if (preset === 'thisMonth') {
            start = new Date(now.getFullYear(), now.getMonth(), 1);
        } else if (preset === 'lastMonth') {
            start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            end = new Date(now.getFullYear(), now.getMonth(), 0);
        }

        const fromStr = toLocalYmd(start);
        const toStr = toLocalYmd(end);
        setDateFrom(fromStr);
        setDateTo(toStr);

        applyReportFilters({
            date_from: fromStr,
            date_to: toStr,
            cashier_id: cashierId,
            payment_method: paymentMethod,
        });
    };

    const handleResetFilters = () => {
        const todayStr = toLocalYmd(new Date());
        setDateFrom(todayStr);
        setDateTo(todayStr);
        setCashierId('all');
        setPaymentMethod('all');
        applyReportFilters({
            date_from: todayStr,
            date_to: todayStr,
            cashier_id: 'all',
            payment_method: 'all',
        });
    };

    const buildPdfUrl = (download: boolean): string => {
        const params = new URLSearchParams({
            date_from: dateFrom || filters.date_from,
            date_to: dateTo || filters.date_to,
            cashier_id: cashierId || 'all',
            payment_method: paymentMethod || 'all',
            include_invoices: includeInvoicesOnPrint ? '1' : '0',
            download: download ? '1' : '0',
        });

        return `/admin/reports/sales/pdf?${params.toString()}`;
    };

    const handleOpenPrintPdf = () => {
        window.open(buildPdfUrl(false), '_blank', 'noopener,noreferrer');
    };

    const handleDownloadPdf = () => {
        window.location.href = buildPdfUrl(true);
    };

    const filteredTransactions = useMemo(() => {
        const q = invoiceSearch.trim().toLowerCase();
        if (!q) return transactions;

        return transactions.filter((tx) => {
            const inv = tx.invoice_number?.toLowerCase() || '';
            const cust = tx.customer_name?.toLowerCase() || '';
            const cashier = tx.cashier?.name?.toLowerCase() || '';
            return inv.includes(q) || cust.includes(q) || cashier.includes(q);
        });
    }, [transactions, invoiceSearch]);

    const selectedCashierLabel = useMemo(() => {
        if (!filters.cashier_id || filters.cashier_id === 'all') return 'All Cashiers';
        const found = cashiers.find((c) => String(c.id) === String(filters.cashier_id));
        return found ? found.name : `Cashier #${filters.cashier_id}`;
    }, [cashiers, filters.cashier_id]);

    const selectedPaymentLabel = useMemo(() => {
        if (!filters.payment_method || filters.payment_method === 'all') return 'All Payment Methods';
        return filters.payment_method.toUpperCase();
    }, [filters.payment_method]);

    const activePreset = useMemo(() => {
        const now = new Date();
        const today = toLocalYmd(now);

        const yestDate = new Date(now);
        yestDate.setDate(now.getDate() - 1);
        const yesterday = toLocalYmd(yestDate);

        const last7Date = new Date(now);
        last7Date.setDate(now.getDate() - 6);
        const last7Start = toLocalYmd(last7Date);

        const thisMonthStart = toLocalYmd(new Date(now.getFullYear(), now.getMonth(), 1));
        const lastMonthStart = toLocalYmd(new Date(now.getFullYear(), now.getMonth() - 1, 1));
        const lastMonthEnd = toLocalYmd(new Date(now.getFullYear(), now.getMonth(), 0));

        if (filters.date_from === today && filters.date_to === today) return 'today';
        if (filters.date_from === yesterday && filters.date_to === yesterday) return 'yesterday';
        if (filters.date_from === last7Start && filters.date_to === today) return 'last7';
        if (filters.date_from === thisMonthStart && filters.date_to === today) return 'thisMonth';
        if (filters.date_from === lastMonthStart && filters.date_to === lastMonthEnd) return 'lastMonth';
        return null;
    }, [filters.date_from, filters.date_to]);

    const handleExportCsv = () => {
        const escapeCsv = (val: unknown): string => {
            const str = String(val ?? '');
            if (str.includes(',') || str.includes('"') || str.includes('\n')) {
                return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
        };

        const rows: unknown[][] = [
            [`${businessName.toUpperCase()} - DAILY / PERIOD SALES & BIR TAX REPORT`],
            ['Period From', filters.date_from, 'Period To', filters.date_to],
            ['Cashier Filter', selectedCashierLabel, 'Payment Filter', selectedPaymentLabel],
            ['Generated At', new Date(generatedAt).toLocaleString('en-PH')],
            [],
            ['=== EXECUTIVE & BIR TAX SUMMARY ==='],
            ['Completed Transactions', summary.tx_count],
            ['Items Dispensed', summary.items_dispensed],
            ['First Invoice', summary.first_invoice || 'N/A'],
            ['Last Invoice', summary.last_invoice || 'N/A'],
            ['Gross Sales', summary.gross_sales.toFixed(2)],
            ['VATable Sales (Net of VAT)', summary.vatable_sales.toFixed(2)],
            ['12% Output VAT', summary.vat_amount.toFixed(2)],
            ['VAT-Exempt Sales', summary.vat_exempt_sales.toFixed(2)],
            ['Zero-Rated Sales', summary.zero_rated_sales.toFixed(2)],
            ['Less: 12% VAT Relief (SC/PWD)', summary.vat_relief_amount.toFixed(2)],
            ['Less: Statutory Discounts (SC/PWD 20%)', summary.statutory_discount_amount.toFixed(2)],
            ['Less: Promo / Custom Discounts', summary.promo_discount_amount.toFixed(2)],
            ['Net Sales Collected', summary.net_sales.toFixed(2)],
            ['Net Revenue (Ex-VAT)', summary.net_revenue_ex_vat.toFixed(2)],
            ['Estimated COGS', summary.estimated_cogs.toFixed(2)],
            ['Estimated Gross Profit', summary.gross_profit.toFixed(2)],
            ['Gross Margin (%)', `${summary.gross_margin_pct.toFixed(2)}%`],
            [],
            ['=== PAYMENT METHOD BREAKDOWN ==='],
            ['Payment Method', 'Transactions', 'Gross Sales', 'Deductions', 'Net Collected', 'Share (%)'],
            ...paymentBreakdown.map((p) => [
                p.label,
                p.tx_count,
                p.gross_sales.toFixed(2),
                p.deductions.toFixed(2),
                p.net_sales.toFixed(2),
                `${p.share_pct}%`,
            ]),
            [],
            ['=== DEPARTMENT BREAKDOWN ==='],
            ['Department', 'Line Items', 'Units Sold', 'Gross Sales', 'Net Sales', 'Estimated COGS', 'Estimated Profit', 'Share (%)'],
            ...departmentBreakdown.map((d) => [
                d.label,
                d.line_count,
                d.units_sold,
                d.gross_sales.toFixed(2),
                d.net_sales.toFixed(2),
                d.estimated_cogs.toFixed(2),
                d.gross_profit.toFixed(2),
                `${d.share_pct}%`,
            ]),
            [],
            ['=== DAILY SALES BREAKDOWN ==='],
            ['Date', 'First Invoice', 'Last Invoice', 'Tx Count', 'Gross Sales', 'VATable Sales', 'VAT-Exempt Sales', '12% VAT', 'VAT Relief', 'Discounts', 'Net Sales', 'Estimated COGS', 'Estimated Profit'],
            ...dailyBreakdown.map((d) => [
                d.date,
                d.first_invoice,
                d.last_invoice,
                d.tx_count,
                d.gross_sales.toFixed(2),
                d.vatable_sales.toFixed(2),
                d.vat_exempt_sales.toFixed(2),
                d.vat_amount.toFixed(2),
                d.vat_relief_amount.toFixed(2),
                d.discount_amount.toFixed(2),
                d.net_sales.toFixed(2),
                d.estimated_cogs.toFixed(2),
                d.gross_profit.toFixed(2),
            ]),
            [],
            ['=== TOP SELLING PRODUCTS ==='],
            ['SKU', 'Product Name', 'Department', 'Qty Sold', 'Base Units Sold', 'Gross Sales', 'Net Sales', 'Estimated COGS', 'Estimated Profit'],
            ...topProducts.map((p) => [
                p.sku,
                p.name,
                departmentLabel(p.product_type),
                p.qty_sold,
                p.base_units_sold,
                p.gross_sales.toFixed(2),
                p.net_sales.toFixed(2),
                p.estimated_cogs.toFixed(2),
                p.gross_profit.toFixed(2),
            ]),
            [],
            ['=== INVOICE REGISTER ==='],
            ['Invoice Number', 'Date & Time', 'Cashier', 'Customer (SC/PWD)', 'Payment Method', 'Status', 'Gross Sales', 'VAT Relief', 'Discount', 'Net Total'],
            ...transactions.map((tx) => [
                tx.invoice_number,
                tx.created_at ? new Date(tx.created_at).toLocaleString('en-PH') : '',
                tx.cashier?.name || 'N/A',
                tx.customer_name || 'Walk-in',
                tx.payment_method.toUpperCase(),
                tx.status.toUpperCase(),
                Number(tx.subtotal || 0).toFixed(2),
                Number(tx.vat_relief_amount || 0).toFixed(2),
                Number(tx.discount_amount || 0).toFixed(2),
                Number(tx.total_amount || 0).toFixed(2),
            ]),
        ];

        const csvContent = '\uFEFF' + rows.map((r) => r.map(escapeCsv).join(',')).join('\r\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        const safeSlug =
            businessName
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '') || 'sampos';
        link.download = `${safeSlug}-sales-report_${filters.date_from}_to_${filters.date_to}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    const totalDeductions = summary.vat_relief_amount + summary.discount_amount;
    const isSingleDay = filters.date_from === filters.date_to;

    return (
        <AdminLayout
            breadcrumbs={[
                { title: 'BIR & Management Reports', href: '/admin/reports' },
                { title: 'Daily / Period Sales', href: '/admin/reports' },
            ]}
        >
            <Head title="Daily / Period Sales Report" />

            {/* Dedicated A4 Print Stylesheet (disabled while 58mm receipt modal is open) */}
            {!selectedReceiptTx && (
                <style>{`
                    @media print {
                        @page {
                            size: A4 portrait;
                            margin: 10mm 12mm;
                        }
                        body {
                            background: #ffffff !important;
                            color: #0f172a !important;
                            -webkit-print-color-adjust: exact;
                            print-color-adjust: exact;
                        }
                        .no-print {
                            display: none !important;
                        }
                        .print-avoid-break {
                            break-inside: avoid;
                            page-break-inside: avoid;
                        }
                        #printable-sales-report {
                            box-shadow: none !important;
                            border: none !important;
                            padding: 0 !important;
                            margin: 0 !important;
                            max-width: 100% !important;
                            width: 100% !important;
                        }
                    }
                `}</style>
            )}

            {/* ==================== SCREEN CONTROLS (HIDDEN ON PRINT) ==================== */}
            <div className="space-y-4 mb-6 no-print">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div>
                        <div className="flex items-center gap-2">
                            <FileTextOutlined className="text-emerald-600 text-xl" />
                            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 m-0 tracking-tight">
                                Printable Reports Center
                            </h1>
                            <Tag color="emerald" className="font-bold uppercase text-[10px] ml-1">
                                Daily / Period Sales
                            </Tag>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-500 m-0 mt-0.5">
                            Generate A4/Letter printable sales, BIR VAT & statutory discount summaries, department margins, and invoice registers.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-2 bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-xs text-slate-700">
                            <span className="font-medium">Include Invoices in PDF:</span>
                            <Switch
                                size="small"
                                checked={includeInvoicesOnPrint}
                                onChange={setIncludeInvoicesOnPrint}
                            />
                        </div>

                        <Button
                            icon={<DownloadOutlined />}
                            onClick={handleExportCsv}
                            className="font-semibold"
                        >
                            Export CSV
                        </Button>

                        <Button
                            icon={<FilePdfOutlined className="text-rose-600" />}
                            onClick={handleDownloadPdf}
                            className="font-semibold"
                        >
                            Download PDF
                        </Button>

                        <Button
                            type="primary"
                            icon={<PrinterOutlined />}
                            onClick={handleOpenPrintPdf}
                            className="bg-emerald-600 hover:bg-emerald-700 border-none font-bold shadow-sm"
                        >
                            Print PDF (A4)
                        </Button>
                    </div>
                </div>

                {/* Filter Toolbar Card */}
                <Card size="small" className="shadow-xs border-slate-200 rounded-xl">
                    <div className="flex flex-col gap-3">
                        {/* Quick Period Pills */}
                        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-2.5">
                            <span className="text-xs font-semibold text-slate-500 mr-1 flex items-center gap-1">
                                <CalendarOutlined /> Quick Period:
                            </span>
                            {(
                                [
                                    { key: 'today', label: 'Today' },
                                    { key: 'yesterday', label: 'Yesterday' },
                                    { key: 'last7', label: 'Last 7 Days' },
                                    { key: 'thisMonth', label: 'This Month' },
                                    { key: 'lastMonth', label: 'Last Month' },
                                ] as const
                            ).map((p) => (
                                <Button
                                    key={p.key}
                                    size="small"
                                    type={activePreset === p.key ? 'primary' : 'default'}
                                    onClick={() => handlePreset(p.key)}
                                    className={
                                        activePreset === p.key
                                            ? 'bg-emerald-600 border-emerald-600 font-semibold text-xs'
                                            : 'text-xs font-medium text-slate-600'
                                    }
                                >
                                    {p.label}
                                </Button>
                            ))}
                        </div>

                        {/* Exact Filters */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
                            <div className="lg:col-span-3">
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                    Date From
                                </label>
                                <Input
                                    type="date"
                                    value={dateFrom}
                                    onChange={(e) => setDateFrom(e.target.value)}
                                    className="w-full"
                                />
                            </div>

                            <div className="lg:col-span-3">
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                    Date To
                                </label>
                                <Input
                                    type="date"
                                    value={dateTo}
                                    onChange={(e) => setDateTo(e.target.value)}
                                    className="w-full"
                                />
                            </div>

                            <div className="lg:col-span-2">
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                    Cashier
                                </label>
                                <Select
                                    value={cashierId}
                                    onChange={setCashierId}
                                    className="w-full"
                                    options={[
                                        { value: 'all', label: 'All Cashiers' },
                                        ...cashiers.map((c) => ({
                                            value: String(c.id),
                                            label: c.name,
                                        })),
                                    ]}
                                />
                            </div>

                            <div className="lg:col-span-2">
                                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                                    Payment Method
                                </label>
                                <Select
                                    value={paymentMethod}
                                    onChange={setPaymentMethod}
                                    className="w-full"
                                    options={[
                                        { value: 'all', label: 'All Methods' },
                                        { value: 'cash', label: 'Cash' },
                                        { value: 'gcash', label: 'GCash' },
                                        { value: 'maya', label: 'Maya' },
                                        { value: 'card', label: 'Card' },
                                    ]}
                                />
                            </div>

                            <div className="lg:col-span-2 flex items-center gap-2">
                                <Button
                                    type="primary"
                                    icon={<FilterOutlined />}
                                    loading={isFiltering}
                                    onClick={() =>
                                        applyReportFilters({
                                            date_from: dateFrom,
                                            date_to: dateTo,
                                            cashier_id: cashierId,
                                            payment_method: paymentMethod,
                                        })
                                    }
                                    className="bg-slate-900 hover:bg-slate-800 border-none font-semibold flex-1"
                                >
                                    Generate
                                </Button>
                                <Tooltip title="Reset to Today">
                                    <Button icon={<ReloadOutlined />} onClick={handleResetFilters} />
                                </Tooltip>
                            </div>
                        </div>
                    </div>
                </Card>
            </div>

            {/* ==================== PRINTABLE A4 REPORT SHEET ==================== */}
            <div
                id="printable-sales-report"
                className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 sm:p-8 text-slate-900 space-y-6"
            >
                {/* 1. OFFICIAL REPORT HEADER */}
                <div className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                    <div>
                        <h2 className="text-lg sm:text-xl font-extrabold tracking-wide uppercase text-slate-900 m-0">
                            {businessName}
                        </h2>
                        {businessTagline && (
                            <p className="text-xs text-slate-600 m-0 font-medium">
                                {businessTagline}
                            </p>
                        )}
                        {(tinNumber || fdaLtoNumber) && (
                            <p className="text-[11px] text-slate-500 m-0">
                                {[
                                    tinNumber ? `TIN: ${tinNumber}` : null,
                                    fdaLtoNumber ? `FDA LTO No: ${fdaLtoNumber}` : null,
                                ]
                                    .filter(Boolean)
                                    .join(' • ')}
                            </p>
                        )}
                        {businessAddress && (
                            <p className="text-[11px] text-slate-500 m-0">{businessAddress}</p>
                        )}
                    </div>

                    <div className="sm:text-right">
                        <div className="inline-block bg-slate-900 text-white text-xs font-bold uppercase tracking-wider px-3 py-1 rounded">
                            {isSingleDay ? 'DAILY SALES & BIR TAX REPORT' : 'PERIOD SALES & BIR TAX REPORT'}
                        </div>
                        <div className="mt-2 text-xs space-y-0.5 text-slate-700">
                            <p className="m-0">
                                <span className="text-slate-500">Report Period:</span>{' '}
                                <span className="font-bold text-slate-900">
                                    {isSingleDay
                                        ? formatDateReadable(filters.date_from)
                                        : `${formatDateReadable(filters.date_from)} — ${formatDateReadable(filters.date_to)}`}
                                </span>
                            </p>
                            <p className="m-0">
                                <span className="text-slate-500">Scope:</span>{' '}
                                <span className="font-semibold">
                                    {selectedCashierLabel} • {selectedPaymentLabel}
                                </span>
                            </p>
                            <p className="m-0">
                                <span className="text-slate-500">Invoice Range:</span>{' '}
                                <span className="font-mono font-semibold">
                                    {summary.first_invoice && summary.last_invoice
                                        ? `${summary.first_invoice} → ${summary.last_invoice}`
                                        : 'No Completed Invoices'}
                                </span>
                            </p>
                            <p className="m-0 text-[11px] text-slate-500">
                                Generated: {new Date(generatedAt).toLocaleString('en-PH')}
                            </p>
                        </div>
                    </div>
                </div>

                {/* 2. EXECUTIVE KPI STRIP */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print-avoid-break">
                    <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/70">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 m-0">
                            Gross Sales
                        </p>
                        <p className="text-lg sm:text-xl font-extrabold font-mono text-slate-900 m-0 mt-1">
                            {peso(summary.gross_sales)}
                        </p>
                        <p className="text-[11px] text-slate-500 m-0 mt-1">
                            {summary.tx_count} completed tx • {summary.items_dispensed} units sold
                        </p>
                    </div>

                    <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/70">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 m-0">
                            VAT Relief & Discounts
                        </p>
                        <p className="text-lg sm:text-xl font-extrabold font-mono text-rose-600 m-0 mt-1">
                            -{peso(totalDeductions)}
                        </p>
                        <p className="text-[11px] text-slate-500 m-0 mt-1">
                            VAT Relief {peso(summary.vat_relief_amount)} • Disc {peso(summary.discount_amount)}
                        </p>
                    </div>

                    <div className="border border-emerald-300 rounded-lg p-3.5 bg-emerald-50/60">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 m-0">
                            Net Sales Collected
                        </p>
                        <p className="text-lg sm:text-xl font-extrabold font-mono text-emerald-700 m-0 mt-1">
                            {peso(summary.net_sales)}
                        </p>
                        <p className="text-[11px] text-emerald-700/80 m-0 mt-1">
                            Avg Basket: {peso(summary.average_basket)}
                        </p>
                    </div>

                    <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/70">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 m-0">
                            Est. Gross Profit (Ex-VAT)
                        </p>
                        <p className="text-lg sm:text-xl font-extrabold font-mono text-slate-900 m-0 mt-1">
                            {peso(summary.gross_profit)}
                        </p>
                        <p className="text-[11px] text-slate-500 m-0 mt-1">
                            COGS {peso(summary.estimated_cogs)} • Margin {summary.gross_margin_pct.toFixed(1)}%
                        </p>
                    </div>
                </div>

                {/* 3. BIR TAX BREAKDOWN & PAYMENT METHOD RECONCILIATION */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print-avoid-break">
                    {/* Left: BIR VAT & Statutory Summary */}
                    <div className="lg:col-span-5 border border-slate-300 rounded-lg overflow-hidden">
                        <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-300 flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                                BIR Tax & Statutory Breakdown
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500">RA 9994 / RA 10754</span>
                        </div>
                        <div className="divide-y divide-slate-200 text-xs">
                            <div className="flex justify-between px-3.5 py-2">
                                <span className="text-slate-600">Gross Sales (Before Deductions)</span>
                                <span className="font-mono font-semibold">{peso(summary.gross_sales)}</span>
                            </div>
                            <div className="flex justify-between px-3.5 py-2">
                                <span className="text-slate-600">VATable Sales (Net of 12% VAT)</span>
                                <span className="font-mono">{peso(summary.vatable_sales)}</span>
                            </div>
                            <div className="flex justify-between px-3.5 py-2">
                                <span className="text-slate-600">12% Output VAT</span>
                                <span className="font-mono">{peso(summary.vat_amount)}</span>
                            </div>
                            <div className="flex justify-between px-3.5 py-2">
                                <span className="text-slate-600">VAT-Exempt Sales</span>
                                <span className="font-mono">{peso(summary.vat_exempt_sales)}</span>
                            </div>
                            <div className="flex justify-between px-3.5 py-2">
                                <span className="text-slate-600">Zero-Rated Sales</span>
                                <span className="font-mono">{peso(summary.zero_rated_sales)}</span>
                            </div>
                            <div className="flex justify-between px-3.5 py-2 text-rose-700 bg-rose-50/40">
                                <span>Less: 12% VAT Relief (SC / PWD)</span>
                                <span className="font-mono">-{peso(summary.vat_relief_amount)}</span>
                            </div>
                            <div className="flex justify-between px-3.5 py-2 text-rose-700 bg-rose-50/40">
                                <span>Less: Senior / PWD 20% Discounts</span>
                                <span className="font-mono">-{peso(summary.statutory_discount_amount)}</span>
                            </div>
                            <div className="flex justify-between px-3.5 py-2 text-rose-700 bg-rose-50/40">
                                <span>Less: Regular / Promo Discounts</span>
                                <span className="font-mono">-{peso(summary.promo_discount_amount)}</span>
                            </div>
                            <div className="flex justify-between px-3.5 py-2.5 bg-slate-900 text-white font-bold">
                                <span>TOTAL NET SALES COLLECTED</span>
                                <span className="font-mono text-sm">{peso(summary.net_sales)}</span>
                            </div>
                            {summary.cancelled_count > 0 && (
                                <div className="flex justify-between px-3.5 py-1.5 bg-amber-50 text-amber-800 text-[11px]">
                                    <span>Voided / Cancelled / Refunded ({summary.cancelled_count} tx)</span>
                                    <span className="font-mono">{peso(summary.cancelled_amount)}</span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Right: Payment Method Breakdown */}
                    <div className="lg:col-span-7 border border-slate-300 rounded-lg overflow-hidden flex flex-col">
                        <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-300 flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                                Collection by Payment Method
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500">Tender Reconciliation</span>
                        </div>
                        <div className="overflow-x-auto flex-1">
                            <table className="w-full text-xs border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                                        <th className="py-2 px-3 font-bold">Payment Method</th>
                                        <th className="py-2 px-3 font-bold text-right">Tx Count</th>
                                        <th className="py-2 px-3 font-bold text-right">Gross Sales</th>
                                        <th className="py-2 px-3 font-bold text-right">Deductions</th>
                                        <th className="py-2 px-3 font-bold text-right">Net Collected</th>
                                        <th className="py-2 px-3 font-bold text-right">Share</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                    {paymentBreakdown.map((row) => (
                                        <tr key={row.method} className="hover:bg-slate-50/70">
                                            <td className="py-2 px-3 font-semibold text-slate-800">{row.label}</td>
                                            <td className="py-2 px-3 text-right font-mono">{row.tx_count}</td>
                                            <td className="py-2 px-3 text-right font-mono">{peso(row.gross_sales)}</td>
                                            <td className="py-2 px-3 text-right font-mono text-rose-600">
                                                {row.deductions > 0 ? `-${peso(row.deductions)}` : peso(0)}
                                            </td>
                                            <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                                {peso(row.net_sales)}
                                            </td>
                                            <td className="py-2 px-3 text-right font-mono text-slate-500">
                                                {row.share_pct.toFixed(1)}%
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                                        <td className="py-2.5 px-3">TOTAL COLLECTIONS</td>
                                        <td className="py-2.5 px-3 text-right font-mono">{summary.tx_count}</td>
                                        <td className="py-2.5 px-3 text-right font-mono">{peso(summary.gross_sales)}</td>
                                        <td className="py-2.5 px-3 text-right font-mono text-rose-700">
                                            {totalDeductions > 0 ? `-${peso(totalDeductions)}` : peso(0)}
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-mono text-emerald-700">
                                            {peso(summary.net_sales)}
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-mono">
                                            {summary.net_sales > 0 ? '100.0%' : '0.0%'}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>
                </div>

                {/* 4. DEPARTMENT PERFORMANCE BREAKDOWN */}
                <div className="border border-slate-300 rounded-lg overflow-hidden print-avoid-break">
                    <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-300 flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                            Sales & Margin by Store Department
                        </span>
                        <span className="text-[10px] font-semibold text-slate-500">
                            Pharmacy (FEFO) vs. Grocery & Medical Supplies
                        </span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                                    <th className="py-2 px-3 font-bold">Department</th>
                                    <th className="py-2 px-3 font-bold text-right">Line Items</th>
                                    <th className="py-2 px-3 font-bold text-right">Units Sold</th>
                                    <th className="py-2 px-3 font-bold text-right">Gross Sales</th>
                                    <th className="py-2 px-3 font-bold text-right">Net Sales</th>
                                    <th className="py-2 px-3 font-bold text-right">Est. COGS</th>
                                    <th className="py-2 px-3 font-bold text-right">Est. Profit (Ex-VAT)</th>
                                    <th className="py-2 px-3 font-bold text-right">Share</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {departmentBreakdown.map((dept) => (
                                    <tr key={dept.department} className="hover:bg-slate-50/70">
                                        <td className="py-2 px-3 font-semibold text-slate-800">{dept.label}</td>
                                        <td className="py-2 px-3 text-right font-mono">{dept.line_count}</td>
                                        <td className="py-2 px-3 text-right font-mono">{dept.units_sold}</td>
                                        <td className="py-2 px-3 text-right font-mono">{peso(dept.gross_sales)}</td>
                                        <td className="py-2 px-3 text-right font-mono font-bold">
                                            {peso(dept.net_sales)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono text-slate-600">
                                            {peso(dept.estimated_cogs)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700">
                                            {peso(dept.gross_profit)}
                                        </td>
                                        <td className="py-2 px-3 text-right font-mono text-slate-500">
                                            {dept.share_pct.toFixed(1)}%
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* 5. DAILY SALES & TAX BREAKDOWN */}
                <div className="border border-slate-300 rounded-lg overflow-hidden">
                    <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-300 flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                            Daily Sales & BIR Tax Schedule
                        </span>
                        <span className="text-[10px] font-semibold text-slate-500">
                            {dailyBreakdown.length} Active Sales Day(s)
                        </span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                                    <th className="py-2 px-3 font-bold">Date</th>
                                    <th className="py-2 px-3 font-bold">Invoice Sequence</th>
                                    <th className="py-2 px-3 font-bold text-right">Tx</th>
                                    <th className="py-2 px-3 font-bold text-right">Gross Sales</th>
                                    <th className="py-2 px-3 font-bold text-right">VATable</th>
                                    <th className="py-2 px-3 font-bold text-right">VAT-Exempt</th>
                                    <th className="py-2 px-3 font-bold text-right">12% VAT</th>
                                    <th className="py-2 px-3 font-bold text-right">Relief & Disc</th>
                                    <th className="py-2 px-3 font-bold text-right">Net Sales</th>
                                    <th className="py-2 px-3 font-bold text-right">Est. Profit</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {dailyBreakdown.length === 0 ? (
                                    <tr>
                                        <td colSpan={10} className="py-6 text-center text-slate-400">
                                            No completed sales recorded for the selected period and filters.
                                        </td>
                                    </tr>
                                ) : (
                                    dailyBreakdown.map((day) => {
                                        const dayDeductions = day.vat_relief_amount + day.discount_amount;
                                        return (
                                            <tr key={day.date} className="hover:bg-slate-50/70">
                                                <td className="py-2 px-3 font-semibold whitespace-nowrap">
                                                    {formatDateReadable(day.date)}
                                                </td>
                                                <td className="py-2 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                                                    {day.first_invoice === day.last_invoice
                                                        ? day.first_invoice
                                                        : `${day.first_invoice} → ${day.last_invoice}`}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono">{day.tx_count}</td>
                                                <td className="py-2 px-3 text-right font-mono">{peso(day.gross_sales)}</td>
                                                <td className="py-2 px-3 text-right font-mono">{peso(day.vatable_sales)}</td>
                                                <td className="py-2 px-3 text-right font-mono">{peso(day.vat_exempt_sales)}</td>
                                                <td className="py-2 px-3 text-right font-mono">{peso(day.vat_amount)}</td>
                                                <td className="py-2 px-3 text-right font-mono text-rose-600">
                                                    {dayDeductions > 0 ? `-${peso(dayDeductions)}` : peso(0)}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                                    {peso(day.net_sales)}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono text-emerald-700 font-semibold">
                                                    {peso(day.gross_profit)}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                            {dailyBreakdown.length > 0 && (
                                <tfoot>
                                    <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                                        <td className="py-2.5 px-3" colSpan={2}>
                                            PERIOD TOTAL
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-mono">{summary.tx_count}</td>
                                        <td className="py-2.5 px-3 text-right font-mono">{peso(summary.gross_sales)}</td>
                                        <td className="py-2.5 px-3 text-right font-mono">{peso(summary.vatable_sales)}</td>
                                        <td className="py-2.5 px-3 text-right font-mono">{peso(summary.vat_exempt_sales)}</td>
                                        <td className="py-2.5 px-3 text-right font-mono">{peso(summary.vat_amount)}</td>
                                        <td className="py-2.5 px-3 text-right font-mono text-rose-700">
                                            {totalDeductions > 0 ? `-${peso(totalDeductions)}` : peso(0)}
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-mono text-emerald-700">
                                            {peso(summary.net_sales)}
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-mono text-emerald-700">
                                            {peso(summary.gross_profit)}
                                        </td>
                                    </tr>
                                </tfoot>
                            )}
                        </table>
                    </div>
                </div>

                {/* 6. TOP SELLING PRODUCTS */}
                {topProducts.length > 0 && (
                    <div className="border border-slate-300 rounded-lg overflow-hidden print-avoid-break">
                        <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-300 flex items-center justify-between">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                                Top Selling Items (Top {topProducts.length})
                            </span>
                            <span className="text-[10px] font-semibold text-slate-500">Ranked by Net Sales</span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                                        <th className="py-2 px-3 font-bold w-8">#</th>
                                        <th className="py-2 px-3 font-bold">SKU</th>
                                        <th className="py-2 px-3 font-bold">Item Description</th>
                                        <th className="py-2 px-3 font-bold">Dept</th>
                                        <th className="py-2 px-3 font-bold text-right">Qty Sold</th>
                                        <th className="py-2 px-3 font-bold text-right">Base Units</th>
                                        <th className="py-2 px-3 font-bold text-right">Net Sales</th>
                                        <th className="py-2 px-3 font-bold text-right">Est. COGS</th>
                                        <th className="py-2 px-3 font-bold text-right">Est. Profit</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                    {topProducts.map((item, idx) => (
                                        <tr key={item.product_id} className="hover:bg-slate-50/70">
                                            <td className="py-1.5 px-3 font-mono text-slate-400">{idx + 1}</td>
                                            <td className="py-1.5 px-3 font-mono text-[11px] text-slate-600">
                                                {item.sku}
                                            </td>
                                            <td className="py-1.5 px-3 font-semibold text-slate-800">{item.name}</td>
                                            <td className="py-1.5 px-3 text-[11px] text-slate-600">
                                                {departmentLabel(item.product_type)}
                                            </td>
                                            <td className="py-1.5 px-3 text-right font-mono">{item.qty_sold}</td>
                                            <td className="py-1.5 px-3 text-right font-mono text-slate-500">
                                                {item.base_units_sold}
                                            </td>
                                            <td className="py-1.5 px-3 text-right font-mono font-bold">
                                                {peso(item.net_sales)}
                                            </td>
                                            <td className="py-1.5 px-3 text-right font-mono text-slate-600">
                                                {peso(item.estimated_cogs)}
                                            </td>
                                            <td className="py-1.5 px-3 text-right font-mono font-semibold text-emerald-700">
                                                {peso(item.gross_profit)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {/* 7. DETAILED INVOICE REGISTER */}
                <div
                    className={`border border-slate-300 rounded-lg overflow-hidden ${
                        !includeInvoicesOnPrint ? 'no-print' : ''
                    }`}
                >
                    <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-300 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                                Official Invoice Register
                            </span>
                            <span className="text-[11px] text-slate-500 ml-2">
                                ({filteredTransactions.length} invoice{filteredTransactions.length === 1 ? '' : 's'})
                            </span>
                        </div>
                        <div className="no-print w-full sm:w-64">
                            <Input
                                size="small"
                                allowClear
                                prefix={<SearchOutlined className="text-slate-400" />}
                                placeholder="Filter invoice, cashier, customer..."
                                value={invoiceSearch}
                                onChange={(e) => setInvoiceSearch(e.target.value)}
                            />
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                                    <th className="py-2 px-3 font-bold">Invoice #</th>
                                    <th className="py-2 px-3 font-bold">Date & Time</th>
                                    <th className="py-2 px-3 font-bold">Cashier</th>
                                    <th className="py-2 px-3 font-bold">Customer / Discount</th>
                                    <th className="py-2 px-3 font-bold">Payment</th>
                                    <th className="py-2 px-3 font-bold text-right">Gross</th>
                                    <th className="py-2 px-3 font-bold text-right">Relief & Disc</th>
                                    <th className="py-2 px-3 font-bold text-right">Net Total</th>
                                    <th className="py-2 px-3 font-bold text-center">Status</th>
                                    <th className="py-2 px-3 font-bold text-center no-print">Receipt</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {filteredTransactions.length === 0 ? (
                                    <tr>
                                        <td colSpan={10} className="py-6 text-center text-slate-400">
                                            No invoices match the current period or search criteria.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredTransactions.map((tx) => {
                                        const txDeduction =
                                            Number(tx.vat_relief_amount || 0) + Number(tx.discount_amount || 0);
                                        return (
                                            <tr key={tx.id} className="hover:bg-slate-50/70">
                                                <td className="py-2 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                                                    {tx.invoice_number}
                                                </td>
                                                <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                                                    {tx.created_at
                                                        ? new Date(tx.created_at).toLocaleString('en-PH', {
                                                              dateStyle: 'short',
                                                              timeStyle: 'short',
                                                          })
                                                        : '—'}
                                                </td>
                                                <td className="py-2 px-3 text-slate-700">
                                                    {tx.cashier?.name || 'Cashier'}
                                                </td>
                                                <td className="py-2 px-3 text-slate-700">
                                                    {tx.customer_name ? (
                                                        <div>
                                                            <span className="font-semibold">{tx.customer_name}</span>
                                                            {tx.discount_type?.name && (
                                                                <span className="text-[10px] text-purple-700 block">
                                                                    {tx.discount_type.name}
                                                                </span>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="text-slate-400">Walk-in</span>
                                                    )}
                                                </td>
                                                <td className="py-2 px-3 uppercase font-semibold text-slate-700">
                                                    {tx.payment_method}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono">
                                                    {peso(tx.subtotal)}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono text-rose-600">
                                                    {txDeduction > 0 ? `-${peso(txDeduction)}` : peso(0)}
                                                </td>
                                                <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                                                    {peso(tx.total_amount)}
                                                </td>
                                                <td className="py-2 px-3 text-center uppercase text-[10px] font-bold">
                                                    <span
                                                        className={
                                                            tx.status === 'completed'
                                                                ? 'text-emerald-700'
                                                                : 'text-rose-600'
                                                        }
                                                    >
                                                        {tx.status}
                                                    </span>
                                                </td>
                                                <td className="py-2 px-3 text-center no-print">
                                                    <Button
                                                        size="small"
                                                        type="link"
                                                        onClick={() => setSelectedReceiptTx(tx)}
                                                        className="text-emerald-700 font-semibold p-0"
                                                    >
                                                        View Slip
                                                    </Button>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* 8. OFFICIAL AUDIT SIGNATORIES */}
                <div className="pt-8 grid grid-cols-1 sm:grid-cols-3 gap-8 text-xs print-avoid-break">
                    <div>
                        <p className="text-[10px] uppercase font-bold text-slate-500 m-0 mb-7">Prepared By:</p>
                        <div className="border-b border-slate-800 pb-1 font-bold text-slate-900">
                            {auth?.user?.name || 'Authorized Administrator'}
                        </div>
                        <p className="text-[11px] text-slate-500 m-0 mt-1">
                            Signature over Printed Name / Date
                        </p>
                    </div>

                    <div>
                        <p className="text-[10px] uppercase font-bold text-slate-500 m-0 mb-7">
                            Checked & Verified By:
                        </p>
                        <div className="border-b border-slate-800 pb-1 font-bold text-slate-900">&nbsp;</div>
                        <p className="text-[11px] text-slate-500 m-0 mt-1">
                            Pharmacist / Shift Supervisor
                        </p>
                    </div>

                    <div>
                        <p className="text-[10px] uppercase font-bold text-slate-500 m-0 mb-7">Approved By:</p>
                        <div className="border-b border-slate-800 pb-1 font-bold text-slate-900">&nbsp;</div>
                        <p className="text-[11px] text-slate-500 m-0 mt-1">
                            Store Owner / Bookkeeper
                        </p>
                    </div>
                </div>
            </div>

            {/* ==================== 58MM THERMAL RECEIPT REPRINT MODAL ==================== */}
            <Modal
                open={!!selectedReceiptTx}
                onCancel={() => setSelectedReceiptTx(null)}
                footer={null}
                width={340}
                title={
                    selectedReceiptTx
                        ? `${receiptTitle} ${selectedReceiptTx.invoice_number}`
                        : receiptTitle
                }
                destroyOnHidden
            >
                {selectedReceiptTx && (
                    <PosReceiptSlip
                        transaction={selectedReceiptTx}
                        onPrinted={() => setSelectedReceiptTx(null)}
                    />
                )}
            </Modal>
        </AdminLayout>
    );
}
