import React, { useCallback, useEffect, useState } from 'react';
import { Button, Drawer, Empty, Input, Modal, Pagination, Spin, Tag, message } from 'antd';
import { DownOutlined, HistoryOutlined, ReloadOutlined, SearchOutlined, SwapOutlined, UpOutlined } from '@ant-design/icons';
import PosReceiptSlip from '@/components/pos-receipt-slip';
import PosReturnModal, { hasReturnableItems, returnableQty } from '@/components/pos-return-modal';
import { useBusinessSettings } from '@/hooks/use-business-settings';
import type { ExchangeDraft, Transaction } from '@/types/pharmacy';

/** Window event the POS page listens to, carrying an ExchangeDraft in `detail`. */
export const START_EXCHANGE_EVENT = 'pos:start-exchange';

interface CashierTransactionHistoryProps {
    open: boolean;
    onClose: () => void;
}

interface HistoryResponse {
    success: boolean;
    date: string;
    summary: { count: number; total: number; cash?: number; cashless?: number };
    transactions: Transaction[];
    current_page: number;
    last_page: number;
    total: number;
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

const STATUS_COLORS: Record<string, string> = {
    completed: 'green',
    cancelled: 'red',
    refunded: 'orange',
};

export default function CashierTransactionHistory({
    open,
    onClose,
}: CashierTransactionHistoryProps) {
    const { receiptTitle } = useBusinessSettings();
    const [date, setDate] = useState<string>(todayLocal());
    const [searchDraft, setSearchDraft] = useState<string>('');
    const [search, setSearch] = useState<string>('');
    const [page, setPage] = useState<number>(1);
    const [loading, setLoading] = useState<boolean>(false);
    const [data, setData] = useState<HistoryResponse | null>(null);
    const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
    const [returnTx, setReturnTx] = useState<Transaction | null>(null);

    const handleStartExchange = (draft: ExchangeDraft) => {
        window.dispatchEvent(new CustomEvent<ExchangeDraft>(START_EXCHANGE_EVENT, { detail: draft }));
        setReturnTx(null);
        handleClose();
        message.success(`Exchange started for ${draft.invoice_number}. Scan the new items.`);
    };
    const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

    const toggleExpanded = (id: number) => {
        setExpandedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    // Collapse everything whenever the visible list changes.
    useEffect(() => {
        setExpandedIds(new Set());
    }, [date, page, search]);

    const fetchHistory = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ date, page: String(page) });
            if (search.trim()) params.set('search', search.trim());

            const response = await fetch(`/cashier/pos/transactions?${params.toString()}`, {
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                },
            });
            const json: HistoryResponse = await response.json();
            if (!response.ok || !json.success) {
                throw new Error(json.error || 'Failed to load transaction history.');
            }
            setData(json);
        } catch (err: unknown) {
            message.error(err instanceof Error ? err.message : 'Failed to load transaction history.');
        } finally {
            setLoading(false);
        }
    }, [date, page, search]);

    useEffect(() => {
        if (open) void fetchHistory();
    }, [open, fetchHistory]);

    // Reset filters to today when the drawer closes, so it reopens fresh.
    const handleClose = () => {
        onClose();
        setDate(todayLocal());
        setSearch('');
        setSearchDraft('');
        setPage(1);
        setData(null);
        setExpandedIds(new Set());
    };

    const transactions = data?.transactions ?? [];

    return (
        <>
            <Drawer
                title={
                    <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                        <HistoryOutlined className="text-emerald-600" />
                        <span>My Transaction History</span>
                    </div>
                }
                placement="right"
                width={460}
                open={open}
                onClose={handleClose}
                destroyOnHidden
                extra={
                    <Button
                        size="small"
                        icon={<ReloadOutlined />}
                        onClick={() => void fetchHistory()}
                        loading={loading}
                    >
                        Refresh
                    </Button>
                }
            >
                {/* Filters */}
                <div className="flex flex-col gap-2 mb-3">
                    <div className="flex items-center gap-2">
                        <Input
                            type="date"
                            value={date}
                            max={todayLocal()}
                            onChange={(e) => {
                                setDate(e.target.value || todayLocal());
                                setPage(1);
                            }}
                            className="w-40"
                        />
                        <Button
                            size="middle"
                            onClick={() => {
                                setDate(todayLocal());
                                setPage(1);
                            }}
                        >
                            Today
                        </Button>
                    </div>
                    <Input.Search
                        allowClear
                        placeholder="Search invoice no., customer, or reference"
                        prefix={<SearchOutlined className="text-slate-400" />}
                        value={searchDraft}
                        onChange={(e) => {
                            setSearchDraft(e.target.value);
                            if (!e.target.value) {
                                setSearch('');
                                setPage(1);
                            }
                        }}
                        onSearch={(value) => {
                            setSearch(value);
                            setPage(1);
                        }}
                    />
                </div>

                {/* Day Summary */}
                <div className="grid grid-cols-2 gap-2 mb-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                        <p className="m-0 text-[11px] font-semibold text-slate-500 uppercase">Sales</p>
                        <p className="m-0 font-mono font-extrabold text-slate-900 text-base">
                            {data?.summary.count ?? 0}
                        </p>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                        <p className="m-0 text-[11px] font-semibold text-emerald-700 uppercase">Total</p>
                        <p className="m-0 font-mono font-extrabold text-emerald-800 text-base">
                            {peso(data?.summary.total)}
                        </p>
                    </div>
                    <div className="col-span-2 grid grid-cols-2 gap-2 text-[11px]">
                        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5">
                            <span className="font-semibold text-slate-500 uppercase">Cash (in drawer)</span>
                            <span className="font-mono font-bold text-slate-800">{peso(data?.summary.cash)}</span>
                        </div>
                        <div className="flex items-center justify-between rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5">
                            <span className="font-semibold text-sky-700 uppercase">Cashless</span>
                            <span className="font-mono font-bold text-sky-800">{peso(data?.summary.cashless)}</span>
                        </div>
                    </div>
                </div>

                {/* List */}
                <Spin spinning={loading}>
                    {transactions.length === 0 ? (
                        <Empty
                            className="py-10"
                            description={loading ? 'Loading…' : 'No transactions for this day.'}
                        />
                    ) : (
                        <div className="flex flex-col gap-2">
                            {transactions.map((tx) => {
                                const itemCount = (tx.items || []).reduce(
                                    (sum, it) => sum + Number(it.quantity || 0),
                                    0,
                                );
                                const hasDiscount = Number(tx.discount_amount || 0) > 0;
                                const returnedUnits = (tx.items || []).reduce(
                                    (sum, it) => sum + Number(it.returned_quantity || 0),
                                    0,
                                );
                                const canReturn = hasReturnableItems(tx);
                                const isExchange = Number(tx.return_credit_amount || 0) > 0;
                                const isExpanded = expandedIds.has(tx.id);
                                return (
                                    <div
                                        key={tx.id}
                                        className={`rounded-xl border bg-white transition-colors ${
                                            isExpanded ? 'border-emerald-300' : 'border-slate-200 hover:border-emerald-400'
                                        }`}
                                    >
                                    <button
                                        type="button"
                                        onClick={() => setSelectedTx(tx)}
                                        title="View / reprint receipt"
                                        className="w-full text-left rounded-t-xl hover:bg-emerald-50/40 px-3 pt-2 pb-1 transition-colors cursor-pointer bg-transparent border-0"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-mono font-bold text-slate-900 text-xs truncate">
                                                {tx.invoice_number}
                                            </span>
                                            <span className="font-mono font-extrabold text-emerald-700 text-sm shrink-0">
                                                {peso(tx.total_amount)}
                                            </span>
                                        </div>
                                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                            <span>
                                                {new Date(tx.created_at || '').toLocaleTimeString('en-US', {
                                                    hour: 'numeric',
                                                    minute: '2-digit',
                                                })}
                                            </span>
                                            <span>·</span>
                                            <span>
                                                {itemCount} item{itemCount === 1 ? '' : 's'}
                                            </span>
                                            <Tag className="m-0 text-[10px] font-bold uppercase px-1 py-0 leading-4">
                                                {tx.payment_method}
                                            </Tag>
                                            {hasDiscount && (
                                                <Tag color="gold" className="m-0 text-[10px] font-bold px-1 py-0 leading-4">
                                                    Disc
                                                </Tag>
                                            )}
                                            {tx.status && tx.status !== 'completed' && (
                                                <Tag
                                                    color={STATUS_COLORS[tx.status] || 'default'}
                                                    className="m-0 text-[10px] font-bold uppercase px-1 py-0 leading-4"
                                                >
                                                    {tx.status}
                                                </Tag>
                                            )}
                                            {returnedUnits > 0 && (
                                                <Tag color={canReturn ? 'orange' : 'red'} className="m-0 text-[10px] font-bold px-1 py-0 leading-4">
                                                    {canReturn ? 'Partially returned' : 'Returned'}
                                                </Tag>
                                            )}
                                            {isExchange && (
                                                <Tag color="blue" className="m-0 text-[10px] font-bold px-1 py-0 leading-4">
                                                    Exchange −{peso(tx.return_credit_amount)}
                                                </Tag>
                                            )}
                                            {tx.customer_name && (
                                                <span className="truncate max-w-35">· {tx.customer_name}</span>
                                            )}
                                        </div>
                                    </button>
                                    {canReturn && (
                                        <div className="px-3 pb-1.5">
                                            <Button
                                                size="small"
                                                block
                                                icon={<SwapOutlined />}
                                                onClick={() => setReturnTx(tx)}
                                            >
                                                Return / Exchange
                                            </Button>
                                        </div>
                                    )}
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            toggleExpanded(tx.id);
                                        }}
                                        className="w-full flex items-center justify-between px-3 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 bg-transparent border-0 border-t border-dashed border-slate-200 cursor-pointer rounded-b-xl"
                                    >
                                        <span>{isExpanded ? 'Hide items' : 'Show items sold'}</span>
                                        {isExpanded ? <UpOutlined /> : <DownOutlined />}
                                    </button>
                                    {isExpanded && (
                                        <ul className="m-0 list-none px-3 pb-2 pt-1 flex flex-col gap-1.5 border-t border-slate-100 bg-slate-50/60 rounded-b-xl">
                                            {(tx.items || []).length === 0 ? (
                                                <li className="text-[11px] text-slate-400">No items recorded.</li>
                                            ) : (
                                                (tx.items || []).map((it) => {
                                                    const p = it.product;
                                                    const unit = it.unit_of_measure?.short_code || it.unit_of_measure?.name || '';
                                                    const itemDisc = Number(it.discount_amount || 0) > 0;
                                                    return (
                                                        <li key={it.id} className="flex items-start justify-between gap-2">
                                                            <div className="min-w-0">
                                                                <p className="m-0 text-xs font-semibold text-slate-800 truncate">
                                                                    {p?.brand_name || p?.generic_name || `Product #${it.product_id}`}
                                                                </p>
                                                                <p className="m-0 text-[10px] text-slate-500 truncate">
                                                                    {[p?.generic_name, p?.dosage_strength].filter(Boolean).join(' · ')}
                                                                </p>
                                                                <p className="m-0 text-[10px] text-slate-500 font-mono">
                                                                    {Number(it.quantity)} {unit} × {peso(it.unit_price)}
                                                                    {itemDisc && (
                                                                        <span className="text-amber-600"> (−{peso(it.discount_amount)})</span>
                                                                    )}
                                                                </p>
                                                                {Number(it.returned_quantity || 0) > 0 && (
                                                                    <p className="m-0 text-[10px] font-semibold text-orange-600">
                                                                        Returned {Number(it.returned_quantity)} · {returnableQty(it)} left returnable
                                                                    </p>
                                                                )}
                                                            </div>
                                                            <span className="font-mono text-xs font-bold text-slate-800 shrink-0">
                                                                {peso(it.total_amount)}
                                                            </span>
                                                        </li>
                                                    );
                                                })
                                            )}
                                        </ul>
                                    )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </Spin>

                {data && data.last_page > 1 && (
                    <div className="mt-3 flex justify-center">
                        <Pagination
                            size="small"
                            current={data.current_page}
                            total={data.total}
                            pageSize={20}
                            showSizeChanger={false}
                            onChange={(p) => setPage(p)}
                        />
                    </div>
                )}
            </Drawer>

            <PosReturnModal
                open={Boolean(returnTx)}
                transaction={returnTx}
                onCancel={() => setReturnTx(null)}
                onConfirm={handleStartExchange}
            />

            {/* Receipt view / reprint */}
            <Modal
                title={
                    selectedTx ? `${receiptTitle} ${selectedTx.invoice_number} (Reprint)` : receiptTitle
                }
                open={Boolean(selectedTx)}
                onCancel={() => setSelectedTx(null)}
                footer={null}
                width={340}
                destroyOnHidden
            >
                {selectedTx && (
                    <PosReceiptSlip
                        transaction={selectedTx}
                        allowDiscountToggle={true}
                        kickDrawerOnPrint={false}
                        onPrinted={() => setSelectedTx(null)}
                    />
                )}
            </Modal>
        </>
    );
}
