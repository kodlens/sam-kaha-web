import React, { useEffect, useRef } from 'react';
import { Button, Modal } from 'antd';
import { RollbackOutlined } from '@ant-design/icons';
import type { Transaction } from '@/types/pharmacy';

interface PosSaleSummaryModalProps {
    open: boolean;
    transaction: Transaction | null;
    onClose: () => void;
}

/** Ignore keys briefly after opening so the Enter that triggered printing doesn't close it. */
const KEY_ARM_DELAY_MS = 300;

const peso = (value: unknown) => `₱${Number(value || 0).toFixed(2)}`;

export default function PosSaleSummaryModal({
    open,
    transaction,
    onClose,
}: PosSaleSummaryModalProps) {
    const buttonRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!open) return;

        const openedAt = Date.now();
        const focusTimer = window.setTimeout(() => {
            buttonRef.current?.focus({ preventScroll: true });
        }, 60);

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.repeat) return;
            if (!['Enter', 'NumpadEnter', 'Escape', 'F9'].includes(e.key)) return;
            e.preventDefault();
            e.stopPropagation();
            if (Date.now() - openedAt < KEY_ARM_DELAY_MS) return;
            onClose();
        };

        window.addEventListener('keydown', onKeyDown, true);
        return () => {
            window.clearTimeout(focusTimer);
            window.removeEventListener('keydown', onKeyDown, true);
        };
    }, [open, onClose]);

    const isCash = (transaction?.payment_method || 'cash') === 'cash';
    const items = transaction?.items || [];
    const returnCredit = Number(transaction?.return_credit_amount || 0);

    return (
        <Modal
            title={
                <div className="flex items-center justify-between pr-6">
                    <span>Sale Completed</span>
                    {transaction?.invoice_number && (
                        <span className="font-mono text-xs font-normal text-slate-500">
                            {transaction.invoice_number}
                        </span>
                    )}
                </div>
            }
            open={open}
            onCancel={onClose}
            maskClosable={false}
            keyboard={false}
            destroyOnHidden
            centered
            width={640}
            footer={
                <Button
                    ref={buttonRef}
                    type="primary"
                    size="large"
                    block
                    icon={<RollbackOutlined />}
                    onClick={onClose}
                    className="font-bold"
                >
                    Return to POS (Enter)
                </Button>
            }
        >
            {transaction && (
                <div className="flex flex-col gap-4">
                    {isCash ? (
                        <>
                            <div className="rounded-lg border-2 border-emerald-500 bg-emerald-50 px-4 py-4 text-center">
                                <p className="m-0 text-sm font-bold tracking-widest text-emerald-700 uppercase">
                                    Change
                                </p>
                                <p className="m-0 font-mono text-6xl leading-tight font-bold text-emerald-600">
                                    {peso(transaction.change_amount)}
                                </p>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-center">
                                    <p className="m-0 text-xs font-bold tracking-wider text-slate-500 uppercase">
                                        Cash Tendered
                                    </p>
                                    <p className="m-0 font-mono text-4xl font-bold text-slate-900">
                                        {peso(transaction.paid_amount)}
                                    </p>
                                </div>
                                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-center">
                                    <p className="m-0 text-xs font-bold tracking-wider text-slate-500 uppercase">
                                        {returnCredit > 0 ? 'Amount Due' : 'Total Due'}
                                    </p>
                                    <p className="m-0 font-mono text-4xl font-bold text-slate-900">
                                        {peso(Number(transaction.total_amount || 0) - returnCredit)}
                                    </p>
                                </div>
                            </div>
                            {returnCredit > 0 && (
                                <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
                                    <span className="font-semibold text-blue-800">
                                        Exchange: new items {peso(transaction.total_amount)} − return credit
                                        {transaction.exchange_return?.return_number
                                            ? ` (${transaction.exchange_return.return_number})`
                                            : ''}
                                    </span>
                                    <span className="font-mono font-bold text-blue-700">−{peso(returnCredit)}</span>
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="rounded-lg border-2 border-blue-500 bg-blue-50 px-4 py-4 text-center">
                            <p className="m-0 text-sm font-bold tracking-widest text-blue-700 uppercase">
                                Paid via {transaction.payment_method}
                            </p>
                            <p className="m-0 font-mono text-6xl leading-tight font-bold text-blue-700">
                                {peso(Number(transaction.total_amount || 0) - returnCredit)}
                            </p>
                            {returnCredit > 0 && (
                                <p className="m-0 text-sm text-blue-700">
                                    after return credit of {peso(returnCredit)}
                                </p>
                            )}
                            {transaction.payment_reference && (
                                <p className="m-0 mt-1 font-mono text-sm text-slate-600">
                                    Ref: {transaction.payment_reference}
                                </p>
                            )}
                        </div>
                    )}

                    <div>
                        <p className="m-0 mb-1 text-xs font-bold tracking-wider text-slate-500 uppercase">
                            Items Sold ({items.length})
                        </p>
                        <div className="max-h-[40vh] overflow-y-auto rounded border border-slate-200">
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-slate-100 text-xs text-slate-600 uppercase">
                                    <tr>
                                        <th className="px-2 py-1.5 text-left">Item</th>
                                        <th className="px-2 py-1.5 text-right">Qty</th>
                                        <th className="px-2 py-1.5 text-right">Price</th>
                                        <th className="px-2 py-1.5 text-right">Amount</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {items.map((item, idx) => {
                                        const name = item.product?.generic_name
                                            ? `${item.product.generic_name} (${item.product.brand_name})`
                                            : item.product?.brand_name;
                                        const dosage = item.product?.dosage_strength
                                            ? ` ${item.product.dosage_strength}`
                                            : '';
                                        const unit =
                                            item.unit_of_measure?.short_code ||
                                            item.unit_of_measure?.name ||
                                            '';
                                        return (
                                            <tr key={idx}>
                                                <td className="px-2 py-1.5 font-medium text-slate-900">
                                                    {name}
                                                    {dosage}
                                                </td>
                                                <td className="px-2 py-1.5 text-right whitespace-nowrap">
                                                    {item.quantity} {unit}
                                                </td>
                                                <td className="px-2 py-1.5 text-right font-mono whitespace-nowrap">
                                                    {peso(item.unit_price)}
                                                </td>
                                                <td className="px-2 py-1.5 text-right font-mono font-semibold whitespace-nowrap">
                                                    {peso(item.subtotal ?? item.total_amount)}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}
        </Modal>
    );
}
