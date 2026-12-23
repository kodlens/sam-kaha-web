import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Input, InputNumber, Modal, Segmented } from 'antd';
import { SwapOutlined } from '@ant-design/icons';
import type { ExchangeDraft, Transaction, TransactionItem } from '@/types/pharmacy';

interface PosReturnModalProps {
    open: boolean;
    transaction: Transaction | null;
    onCancel: () => void;
    onConfirm: (draft: ExchangeDraft) => void;
}

type Disposition = 'restock' | 'waste';

const peso = (value: number) =>
    `₱${value.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const itemDisplayName = (item: TransactionItem): string => {
    const p = item.product;
    if (!p) return 'Item';
    const base = p.generic_name ? `${p.generic_name} (${p.brand_name})` : p.brand_name;
    return p.dosage_strength ? `${base} ${p.dosage_strength}` : base;
};

export const returnableQty = (item: TransactionItem): number =>
    Math.max(0, Number(item.quantity || 0) - Number(item.returned_quantity || 0));

export const hasReturnableItems = (tx: Transaction): boolean =>
    tx.status === 'completed' && (tx.items || []).some((i) => returnableQty(i) > 0);

/**
 * Per-unit credit = what the customer actually paid for one unit: the line net
 * (after item discounts) times the sale's paid ratio (order-level / SC-PWD discounts).
 * Mirrors SalesReturnService::validateAndPrice. The server value is authoritative.
 */
const unitCreditFor = (tx: Transaction, item: TransactionItem): number => {
    const items = tx.items || [];
    const itemsNet = items.reduce((s, i) => s + Number(i.total_amount || 0), 0);
    const ratio = itemsNet > 0 ? Math.min(1, Number(tx.total_amount || 0) / itemsNet) : 0;
    const qty = Number(item.quantity || 0);
    if (qty <= 0) return 0;
    return Math.round((Number(item.total_amount || 0) / qty) * ratio * 100) / 100;
};

export default function PosReturnModal({ open, transaction, onCancel, onConfirm }: PosReturnModalProps) {
    const [qtys, setQtys] = useState<Record<number, number>>({});
    const [dispositions, setDispositions] = useState<Record<number, Disposition>>({});
    const [reason, setReason] = useState('');

    useEffect(() => {
        if (open) {
            setQtys({});
            setDispositions({});
            setReason('');
        }
    }, [open, transaction?.id]);

    const lines = useMemo(() => {
        if (!transaction) return [];
        return (transaction.items || []).map((item) => {
            const qty = qtys[item.id] ?? 0;
            const unitCredit = unitCreditFor(transaction, item);
            return {
                item,
                name: itemDisplayName(item),
                remaining: returnableQty(item),
                qty,
                unitCredit,
                credit: Math.round(unitCredit * qty * 100) / 100,
                disposition: dispositions[item.id] ?? 'restock',
            };
        });
    }, [transaction, qtys, dispositions]);

    const totalCredit = Math.round(lines.reduce((s, l) => s + l.credit, 0) * 100) / 100;
    const selected = lines.filter((l) => l.qty > 0);

    const handleConfirm = () => {
        if (!transaction || selected.length === 0) return;
        onConfirm({
            transaction_id: transaction.id,
            invoice_number: transaction.invoice_number,
            reason: reason.trim() || null,
            credit: totalCredit,
            items: selected.map((l) => ({
                transaction_item_id: l.item.id,
                name: l.name,
                quantity: l.qty,
                disposition: l.disposition,
                credit: l.credit,
            })),
        });
    };

    return (
        <Modal
            title={
                <span>
                    <SwapOutlined className="mr-2" />
                    Return / Exchange — {transaction?.invoice_number}
                </span>
            }
            open={open}
            onCancel={onCancel}
            onOk={handleConfirm}
            okText={`Start Exchange (${peso(totalCredit)} credit)`}
            okButtonProps={{ disabled: selected.length === 0 }}
            width={760}
            destroyOnHidden
            maskClosable={false}
        >
            <Alert
                type="info"
                showIcon
                className="mb-3"
                message="Choose the items being returned. Their value becomes credit for new items in this visit — the new items must cost at least the credit."
            />

            <div className="max-h-[50vh] overflow-y-auto rounded border border-slate-200">
                <table className="w-full text-sm">
                    <thead className="sticky top-0 z-10 bg-slate-100 text-xs text-slate-600 uppercase">
                        <tr>
                            <th className="px-2 py-1.5 text-left">Item</th>
                            <th className="px-2 py-1.5 text-right">Sold</th>
                            <th className="px-2 py-1.5 text-right">Returned</th>
                            <th className="px-2 py-1.5 text-center">Return qty</th>
                            <th className="px-2 py-1.5 text-center">Returned item goes to</th>
                            <th className="px-2 py-1.5 text-right">Credit</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {lines.map((l) => {
                            const unit = l.item.unit_of_measure?.short_code || l.item.unit_of_measure?.name || '';
                            const done = l.remaining === 0;
                            return (
                                <tr key={l.item.id} className={done ? 'text-slate-400' : ''}>
                                    <td className="px-2 py-1.5">
                                        <div className="font-medium">{l.name}</div>
                                        <div className="text-xs text-slate-500">
                                            {peso(l.unitCredit)} / {unit || 'unit'}
                                        </div>
                                    </td>
                                    <td className="px-2 py-1.5 text-right whitespace-nowrap">
                                        {l.item.quantity} {unit}
                                    </td>
                                    <td className="px-2 py-1.5 text-right">{Number(l.item.returned_quantity || 0)}</td>
                                    <td className="px-2 py-1.5 text-center">
                                        <InputNumber
                                            min={0}
                                            max={l.remaining}
                                            precision={0}
                                            disabled={done}
                                            value={l.qty}
                                            onChange={(v) =>
                                                setQtys((prev) => ({
                                                    ...prev,
                                                    [l.item.id]: Math.min(l.remaining, Math.max(0, Number(v || 0))),
                                                }))
                                            }
                                            style={{ width: 72 }}
                                        />
                                    </td>
                                    <td className="px-2 py-1.5 text-center">
                                        <Segmented
                                            size="small"
                                            disabled={done || l.qty === 0}
                                            value={l.disposition}
                                            onChange={(v) =>
                                                setDispositions((prev) => ({ ...prev, [l.item.id]: v as Disposition }))
                                            }
                                            options={[
                                                { label: 'Back to stock', value: 'restock' },
                                                { label: 'Waste', value: 'waste' },
                                            ]}
                                        />
                                    </td>
                                    <td className="px-2 py-1.5 text-right font-mono font-semibold whitespace-nowrap">
                                        {l.qty > 0 ? peso(l.credit) : '—'}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                <Input.TextArea
                    placeholder="Reason for return (optional)"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={255}
                    autoSize={{ minRows: 1, maxRows: 3 }}
                    className="flex-1"
                />
                <div className="rounded-lg border-2 border-emerald-500 bg-emerald-50 px-4 py-2 text-right">
                    <div className="text-xs font-bold tracking-wider text-emerald-700 uppercase">Return credit</div>
                    <div className="font-mono text-2xl font-bold text-emerald-600">{peso(totalCredit)}</div>
                </div>
            </div>
        </Modal>
    );
}
