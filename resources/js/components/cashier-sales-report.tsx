import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Empty, Input, Modal, Segmented, Table, Tag, Tooltip, message } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { BarChartOutlined, PrinterOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { Product, UnitOfMeasure } from '@/types/pharmacy';

interface CashierSalesReportProps {
    open: boolean;
    onClose: () => void;
    cashierName?: string;
}

type PaymentMethod = 'cash' | 'gcash' | 'maya' | 'card';
type PaymentFilter = 'all' | 'cash' | 'cashless';

interface SoldProductRow {
    key: number;
    transaction_id: number;
    invoice_number: string;
    sold_at: string | null;
    payment_method: PaymentMethod;
    payment_reference: string | null;
    product_id: number;
    unit_of_measure_id: number;
    product: Pick<Product, 'id' | 'sku' | 'brand_name' | 'generic_name' | 'dosage_strength' | 'dosage_form'> | null;
    unit_of_measure: Pick<UnitOfMeasure, 'id' | 'name' | 'short_code'> | null;
    quantity: number;
    unit_price: number;
    gross: number;
    discount: number;
    total: number;
}

const PAYMENT_TAG_COLORS: Record<string, string> = {
    cash: 'green',
    gcash: 'blue',
    maya: 'cyan',
    card: 'purple',
};

const formatTime = (iso: string | null) =>
    iso
        ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
        : '—';

interface SalesReportResponse {
    success: boolean;
    date: string;
    summary: {
        transactions: number;
        items_qty: number;
        gross: number;
        discount: number;
        net: number;
        transactions_total: number;
        cash_total: number;
        cashless_total: number;
    };
    products: SoldProductRow[];
    error?: string;
}

const todayLocal = (): string => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const peso = (value: number | string | undefined | null) =>
    `₱${Number(value || 0).toLocaleString('en-PH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;

const qty = (value: number) => Number(value || 0).toLocaleString('en-PH', { maximumFractionDigits: 2 });

const PRINT_AREA_ID = 'cashier-sales-report-print';

export default function CashierSalesReport({ open, onClose, cashierName }: CashierSalesReportProps) {
    const [date, setDate] = useState<string>(todayLocal());
    const [search, setSearch] = useState<string>('');
    const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
    const [loading, setLoading] = useState<boolean>(false);
    const [data, setData] = useState<SalesReportResponse | null>(null);

    const fetchReport = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ date });
            const response = await fetch(`/cashier/pos/sales-report?${params.toString()}`, {
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                },
            });
            const json: SalesReportResponse = await response.json();
            if (!response.ok || !json.success) {
                throw new Error(json.error || 'Failed to load sales report.');
            }
            setData(json);
        } catch (err: unknown) {
            message.error(err instanceof Error ? err.message : 'Failed to load sales report.');
        } finally {
            setLoading(false);
        }
    }, [date]);

    useEffect(() => {
        if (open) void fetchReport();
    }, [open, fetchReport]);

    const handleClose = () => {
        onClose();
        setDate(todayLocal());
        setSearch('');
        setPaymentFilter('all');
        setData(null);
    };

    const rows = useMemo(() => {
        let list = data?.products ?? [];
        if (paymentFilter === 'cash') list = list.filter((r) => r.payment_method === 'cash');
        if (paymentFilter === 'cashless') list = list.filter((r) => r.payment_method !== 'cash');
        const term = search.trim().toLowerCase();
        if (!term) return list;
        return list.filter((r) =>
            [
                r.product?.brand_name,
                r.product?.generic_name,
                r.product?.sku,
                r.product?.dosage_strength,
                r.invoice_number,
                r.payment_reference,
            ]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(term)),
        );
    }, [data, search, paymentFilter]);

    const totals = useMemo(
        () =>
            rows.reduce(
                (acc, r) => ({
                    quantity: acc.quantity + Number(r.quantity || 0),
                    discount: acc.discount + Number(r.discount || 0),
                    total: acc.total + Number(r.total || 0),
                }),
                { quantity: 0, discount: 0, total: 0 },
            ),
        [rows],
    );

    const columns: ColumnsType<SoldProductRow> = [
        {
            title: 'Time',
            dataIndex: 'sold_at',
            key: 'sold_at',
            width: 80,
            render: (v: string | null) => <span className="text-xs text-slate-600 whitespace-nowrap">{formatTime(v)}</span>,
            sorter: (a, b) => new Date(a.sold_at || 0).getTime() - new Date(b.sold_at || 0).getTime(),
        },
        {
            title: 'Invoice',
            dataIndex: 'invoice_number',
            key: 'invoice_number',
            width: 120,
            render: (v: string) => <span className="font-mono text-[11px] text-slate-700">{v}</span>,
        },
        {
            title: 'Product',
            key: 'product',
            render: (_v, r) => (
                <div className="min-w-0">
                    <p className="m-0 font-semibold text-slate-800 text-xs">
                        {r.product?.brand_name || r.product?.generic_name || `Product #${r.product_id}`}
                    </p>
                    <p className="m-0 text-[11px] text-slate-500">
                        {[r.product?.sku, r.product?.generic_name, r.product?.dosage_strength, r.product?.dosage_form]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>
                </div>
            ),
            sorter: (a, b) => (a.product?.brand_name || '').localeCompare(b.product?.brand_name || ''),
        },
        {
            title: 'Qty',
            dataIndex: 'quantity',
            key: 'quantity',
            align: 'right',
            width: 80,
            render: (v: number, r) => (
                <span className="whitespace-nowrap">
                    <span className="font-mono font-bold">{qty(v)}</span>{' '}
                    <span className="text-[11px] text-slate-500">
                        {r.unit_of_measure?.short_code || r.unit_of_measure?.name || ''}
                    </span>
                </span>
            ),
            sorter: (a, b) => a.quantity - b.quantity,
        },
        {
            title: 'Payment',
            dataIndex: 'payment_method',
            key: 'payment_method',
            align: 'center',
            width: 85,
            render: (v: PaymentMethod, r) => {
                const tag = (
                    <Tag color={PAYMENT_TAG_COLORS[v] || 'default'} className="m-0 text-[10px] font-bold uppercase">
                        {v}
                    </Tag>
                );
                return r.payment_reference ? <Tooltip title={`Ref: ${r.payment_reference}`}>{tag}</Tooltip> : tag;
            },
        },
        {
            title: 'Discount',
            dataIndex: 'discount',
            key: 'discount',
            align: 'right',
            width: 100,
            render: (v: number) => (
                <span className={`font-mono ${v > 0 ? 'text-amber-600' : 'text-slate-400'}`}>{peso(v)}</span>
            ),
        },
        {
            title: 'Total',
            dataIndex: 'total',
            key: 'total',
            align: 'right',
            width: 110,
            render: (v: number) => <span className="font-mono font-bold text-emerald-700">{peso(v)}</span>,
            sorter: (a, b) => a.total - b.total,
        },
    ];

    const handlePrint = () => {
        document.body.classList.add('printing-sales-report');
        const cleanup = () => {
            document.body.classList.remove('printing-sales-report');
            window.removeEventListener('afterprint', cleanup);
        };
        window.addEventListener('afterprint', cleanup);
        window.print();
    };

    const displayDate = new Date(`${date}T00:00:00`).toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });

    return (
        <Modal
            title={
                <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                    <BarChartOutlined className="text-emerald-600" />
                    <span>Sales Report – Items Sold</span>
                </div>
            }
            open={open}
            onCancel={handleClose}
            width={900}
            destroyOnHidden
            footer={[
                <Button key="print" icon={<PrinterOutlined />} onClick={handlePrint} disabled={!rows.length}>
                    Print
                </Button>,
                <Button key="close" type="primary" className="bg-emerald-600" onClick={handleClose}>
                    Close
                </Button>,
            ]}
        >
            <style>{`
                @media print {
                    body.printing-sales-report * { visibility: hidden !important; }
                    body.printing-sales-report #${PRINT_AREA_ID},
                    body.printing-sales-report #${PRINT_AREA_ID} * { visibility: visible !important; }
                    body.printing-sales-report #${PRINT_AREA_ID} {
                        position: fixed; inset: 0; padding: 16px; background: #fff;
                    }
                    body.printing-sales-report .no-print { display: none !important; }
                    body.printing-sales-report #${PRINT_AREA_ID} .ant-table-body {
                        max-height: none !important; overflow: visible !important;
                    }
                }
            `}</style>

            {/* Filters */}
            <div className="no-print flex flex-wrap items-center gap-2 mb-3">
                <Input
                    type="date"
                    value={date}
                    max={todayLocal()}
                    onChange={(e) => setDate(e.target.value || todayLocal())}
                    className="w-40"
                />
                <Button onClick={() => setDate(todayLocal())}>Today</Button>
                <Button icon={<ReloadOutlined />} onClick={() => void fetchReport()} loading={loading}>
                    Refresh
                </Button>
                <Segmented<PaymentFilter>
                    value={paymentFilter}
                    onChange={(v) => setPaymentFilter(v)}
                    options={[
                        { label: 'All', value: 'all' },
                        { label: 'Cash', value: 'cash' },
                        { label: 'Cashless', value: 'cashless' },
                    ]}
                />
                <Input
                    allowClear
                    placeholder="Filter product, SKU, invoice, or ref no."
                    prefix={<SearchOutlined className="text-slate-400" />}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="flex-1 min-w-48"
                />
            </div>

            <div id={PRINT_AREA_ID}>
                <div className="mb-2">
                    <p className="m-0 text-sm font-bold text-slate-800">Items Sold — {displayDate}
                        {paymentFilter !== 'all' && (
                            <span className="ml-1 font-normal text-slate-500">({paymentFilter} only)</span>
                        )}</p>
                    {cashierName && <p className="m-0 text-xs text-slate-500">Cashier: {cashierName}</p>}
                </div>

                {/* Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                        <p className="m-0 text-[11px] font-semibold text-slate-500 uppercase">Transactions</p>
                        <p className="m-0 font-mono font-extrabold text-slate-900 text-base">
                            {data?.summary.transactions ?? 0}
                        </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                        <p className="m-0 text-[11px] font-semibold text-slate-500 uppercase">Qty Sold</p>
                        <p className="m-0 font-mono font-extrabold text-slate-900 text-base">
                            {qty(data?.summary.items_qty ?? 0)}
                        </p>
                    </div>
                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                        <p className="m-0 text-[11px] font-semibold text-amber-700 uppercase">Discounts</p>
                        <p className="m-0 font-mono font-extrabold text-amber-800 text-base">
                            {peso(data?.summary.discount)}
                        </p>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                        <p className="m-0 text-[11px] font-semibold text-emerald-700 uppercase">Net Sales</p>
                        <p className="m-0 font-mono font-extrabold text-emerald-800 text-base">
                            {peso(data?.summary.transactions_total)}
                        </p>
                        <p className="m-0 mt-0.5 text-[10px] text-emerald-700 font-mono">
                            Cash {peso(data?.summary.cash_total)} · Cashless {peso(data?.summary.cashless_total)}
                        </p>
                    </div>
                </div>

                <Table<SoldProductRow>
                    size="small"
                    rowKey="key"
                    loading={loading}
                    columns={columns}
                    dataSource={rows}
                    pagination={false}
                    scroll={{ y: 380 }}
                    locale={{
                        emptyText: (
                            <Empty
                                image={Empty.PRESENTED_IMAGE_SIMPLE}
                                description={
                                    search || paymentFilter !== 'all'
                                        ? 'No items match your filter.'
                                        : 'No items sold on this day.'
                                }
                            />
                        ),
                    }}
                    summary={() =>
                        rows.length > 0 ? (
                            <Table.Summary fixed>
                                <Table.Summary.Row className="bg-slate-50 font-bold">
                                    <Table.Summary.Cell index={0} colSpan={3}>
                                        <span className="text-xs">
                                            {rows.length} item{rows.length === 1 ? '' : 's'} sold
                                        </span>
                                    </Table.Summary.Cell>
                                    <Table.Summary.Cell index={3} align="right">
                                        <span className="font-mono">{qty(totals.quantity)}</span>
                                    </Table.Summary.Cell>
                                    <Table.Summary.Cell index={4} />
                                    <Table.Summary.Cell index={5} align="right">
                                        <span className="font-mono text-amber-700">{peso(totals.discount)}</span>
                                    </Table.Summary.Cell>
                                    <Table.Summary.Cell index={6} align="right">
                                        <span className="font-mono text-emerald-700">{peso(totals.total)}</span>
                                    </Table.Summary.Cell>
                                </Table.Summary.Row>
                            </Table.Summary>
                        ) : null
                    }
                />
            </div>
        </Modal>
    );
}
