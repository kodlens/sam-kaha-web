import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Switch, Tooltip, message } from 'antd';
import { PrinterOutlined, SettingOutlined } from '@ant-design/icons';
import QzPrinterModal from '@/components/qz-printer-modal';
import ThermalPrintStyles from '@/components/thermal-print-styles';
import {
    APPLICATION_FOOTER_NAME,
    useBusinessSettings,
} from '@/hooks/use-business-settings';
import { buildSalesOrderEscPos } from '@/lib/escpos-58mm';
import {
    QzPrintError,
    getSavedDrawerPin,
    getSavedPrintMode,
    printRawEscPos,
    shouldKickDrawerForPayment,
} from '@/lib/qz-printer';
import { printThermalElement } from '@/lib/thermal-print';
import type { Transaction } from '@/types/pharmacy';

interface PosReceiptSlipProps {
    transaction: Transaction;
    onPrint?: () => void;
    onPrinted?: () => void;
    autoFocusPrint?: boolean;
    kickDrawerOnPrint?: boolean;
    /** Show a toggle that lets the user hide discount lines on the printed receipt. */
    allowDiscountToggle?: boolean;
}

export default function PosReceiptSlip({
    transaction,
    onPrint,
    onPrinted,
    autoFocusPrint = true,
    kickDrawerOnPrint = false,
    allowDiscountToggle = false,
}: PosReceiptSlipProps) {
    // When the toggle is offered (cashier side), discounts are hidden by default.
    // Without the toggle (e.g. admin reports), discounts always show.
    const [showDiscounts, setShowDiscounts] = useState(!allowDiscountToggle);
    const receiptRef = useRef<HTMLDivElement>(null);
    const printButtonRef = useRef<HTMLButtonElement>(null);
    const [isPrinting, setIsPrinting] = useState(false);
    const [isPrinterModalOpen, setIsPrinterModalOpen] = useState(false);
    const [pendingPrintAfterSelect, setPendingPrintAfterSelect] =
        useState(false);

    const {
        businessName,
        businessTagline,
        businessAddress,
        fdaLtoNumber,
        tinNumber,
        receiptTitle,
        receiptFooterNote,
        showBirTaxBreakdown,
    } = useBusinessSettings();

    const executeBrowserPrint = useCallback(() => {
        printThermalElement(
            receiptRef.current,
            `${receiptTitle} ${transaction.invoice_number}`,
        );
        window.setTimeout(() => {
            onPrinted?.();
        }, 120);
    }, [onPrinted, receiptTitle, transaction.invoice_number]);

    const executeQzPrint = useCallback(
        async (explicitPrinter?: string) => {
            setIsPrinting(true);
            try {
                const shouldKick = Boolean(
                    kickDrawerOnPrint &&
                    shouldKickDrawerForPayment(transaction.payment_method),
                );
                const payload = buildSalesOrderEscPos(
                    transaction,
                    {
                        businessName,
                        businessTagline,
                        businessAddress,
                        fdaLtoNumber,
                        tinNumber,
                        receiptTitle,
                        receiptFooterNote,
                        showBirTaxBreakdown,
                    },
                    {
                        kickDrawer: shouldKick,
                        drawerPin: getSavedDrawerPin(),
                        hideDiscounts: !showDiscounts,
                    },
                );
                const usedPrinter = await printRawEscPos(
                    payload,
                    explicitPrinter,
                    `${receiptTitle} ${transaction.invoice_number}`,
                );
                message.success(`Sent to ${usedPrinter}`);
                onPrinted?.();
            } catch (err: unknown) {
                if (err instanceof QzPrintError) {
                    if (err.code === 'NO_PRINTER_SELECTED') {
                        setPendingPrintAfterSelect(true);
                        setIsPrinterModalOpen(true);
                        return;
                    }
                    if (err.code === 'QZ_NOT_RUNNING') {
                        message.warning(
                            'QZ Tray is not detected. Start QZ Tray or use Browser Print.',
                        );
                        setPendingPrintAfterSelect(true);
                        setIsPrinterModalOpen(true);
                        return;
                    }
                }
                message.error(
                    err instanceof Error
                        ? err.message
                        : 'QZ Tray print failed.',
                );
            } finally {
                setIsPrinting(false);
            }
        },
        [
            businessAddress,
            businessName,
            businessTagline,
            fdaLtoNumber,
            kickDrawerOnPrint,
            onPrinted,
            receiptFooterNote,
            receiptTitle,
            showBirTaxBreakdown,
            showDiscounts,
            tinNumber,
            transaction,
        ],
    );

    const handlePrint = useCallback(() => {
        if (isPrinting) return;
        if (onPrint) {
            onPrint();
            onPrinted?.();
            return;
        }
        if (getSavedPrintMode() === 'qz') {
            void executeQzPrint();
        } else {
            executeBrowserPrint();
        }
    }, [executeBrowserPrint, executeQzPrint, isPrinting, onPrint, onPrinted]);

    useEffect(() => {
        if (!autoFocusPrint || isPrinterModalOpen) return;

        const t1 = window.setTimeout(() => {
            printButtonRef.current?.focus({ preventScroll: true });
        }, 50);
        const t2 = window.setTimeout(() => {
            printButtonRef.current?.focus({ preventScroll: true });
        }, 220);

        return () => {
            window.clearTimeout(t1);
            window.clearTimeout(t2);
        };
    }, [autoFocusPrint, isPrinterModalOpen]);

    useEffect(() => {
        if (!autoFocusPrint || isPrinterModalOpen) return;

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Enter' || e.repeat || isPrinting) return;

            const active = document.activeElement as HTMLElement | null;
            if (active) {
                const tag = active.tagName;
                if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
                    return;
                }
                if (
                    (tag === 'BUTTON' ||
                        active.getAttribute('role') === 'button') &&
                    active !== printButtonRef.current
                ) {
                    return;
                }
            }

            e.preventDefault();
            e.stopPropagation();
            handlePrint();
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [autoFocusPrint, handlePrint, isPrinterModalOpen, isPrinting]);

    useEffect(() => {
        if (!autoFocusPrint || isPrinterModalOpen) return;

        const t1 = window.setTimeout(() => {
            printButtonRef.current?.focus({ preventScroll: true });
        }, 50);
        const t2 = window.setTimeout(() => {
            printButtonRef.current?.focus({ preventScroll: true });
        }, 220);

        return () => {
            window.clearTimeout(t1);
            window.clearTimeout(t2);
        };
    }, [autoFocusPrint, isPrinterModalOpen]);

    useEffect(() => {
        if (!autoFocusPrint || isPrinterModalOpen) return;

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Enter' || e.repeat || isPrinting) return;

            const active = document.activeElement as HTMLElement | null;
            if (active) {
                const tag = active.tagName;
                if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
                    return;
                }
                if (
                    (tag === 'BUTTON' ||
                        active.getAttribute('role') === 'button') &&
                    active !== printButtonRef.current
                ) {
                    return;
                }
            }

            e.preventDefault();
            e.stopPropagation();
            handlePrint();
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [autoFocusPrint, handlePrint, isPrinterModalOpen, isPrinting]);

    const subtotal = Number(transaction.subtotal || 0);
    const vatableSales = Number(transaction.vatable_sales || 0);
    const vatExemptSales = Number(transaction.vat_exempt_sales || 0);
    const vatAmount = Number(transaction.vat_amount || 0);
    const vatReliefAmount = Number(transaction.vat_relief_amount || 0);
    const discountAmount = Number(transaction.discount_amount || 0);
    const itemDiscountTotal =
        Math.round(
            (transaction.items || []).reduce(
                (sum, it) => sum + Number(it.discount_amount || 0),
                0,
            ) * 100,
        ) / 100;
    const orderDiscountTotal =
        Math.round(Math.max(0, discountAmount - itemDiscountTotal) * 100) / 100;
    const totalAmount = Number(transaction.total_amount || 0);
    const paidAmount = Number(transaction.paid_amount || 0);
    const changeAmount = Number(transaction.change_amount || 0);

    const hasDeductions = vatReliefAmount > 0 || discountAmount > 0;
    const hasAnyDiscount = discountAmount > 0 || itemDiscountTotal > 0;

    return (
        <div className="thermal-slip-wrapper flex flex-col items-center">
            <ThermalPrintStyles />

            {/* Discount visibility toggle (cashier only) */}
            {allowDiscountToggle && (
                <div className="no-print mb-2 flex w-full items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs">
                    <span className="font-semibold text-slate-700">
                        Show discount on receipt
                        {!hasAnyDiscount && (
                            <span className="ml-1 font-normal text-slate-400">
                                (no discount on this sale)
                            </span>
                        )}
                    </span>
                    <Switch
                        size="small"
                        checked={showDiscounts}
                        onChange={setShowDiscounts}
                        checkedChildren="Show"
                        unCheckedChildren="Hide"
                    />
                </div>
            )}

            {/* Action Bar */}
            <div className="no-print mb-2.5 flex w-full items-center justify-end gap-1.5">
                <Tooltip title="QZ Tray / 58mm Printer Settings">
                    <Button
                        icon={<SettingOutlined />}
                        onClick={() => {
                            setPendingPrintAfterSelect(false);
                            setIsPrinterModalOpen(true);
                        }}
                    />
                </Tooltip>
                <Button
                    ref={printButtonRef}
                    type="primary"
                    icon={<PrinterOutlined />}
                    loading={isPrinting}
                    onClick={handlePrint}
                    className="bg-emerald-600 font-bold hover:bg-emerald-500"
                >
                    Print {receiptTitle} (58mm)
                </Button>
            </div>

            <QzPrinterModal
                open={isPrinterModalOpen}
                onClose={() => {
                    setIsPrinterModalOpen(false);
                    setPendingPrintAfterSelect(false);
                }}
                onSelectAndPrint={
                    pendingPrintAfterSelect
                        ? (printer) => void executeQzPrint(printer)
                        : undefined
                }
                onFallbackBrowserPrint={executeBrowserPrint}
            />

            {/* 58mm Borderless Thermal POS Slip Container */}
            <div
                ref={receiptRef}
                id="printable-pos-receipt"
                className="w-full max-w-[58mm] bg-white px-1.5 py-1 font-mono text-[9.5px] leading-[1.15] text-slate-950 selection:bg-emerald-100"
            >
                {/* Store Header */}
                <div className="border-b border-dashed border-slate-400 pb-1 text-center">
                    <p className="m-0 text-[11px] leading-tight font-bold tracking-tight wrap-break-word uppercase">
                        {businessName}
                    </p>
                    {businessTagline && (
                        <p className="m-0 text-[8.5px] leading-tight wrap-break-word text-slate-700">
                            {businessTagline}
                        </p>
                    )}
                    {fdaLtoNumber && (
                        <p className="m-0 text-[8.5px] leading-tight wrap-break-word text-slate-600">
                            FDA LTO No: {fdaLtoNumber}
                        </p>
                    )}
                    {tinNumber && (
                        <p className="m-0 text-[8.5px] leading-tight wrap-break-word text-slate-600">
                            TIN: {tinNumber}
                        </p>
                    )}
                    {businessAddress && (
                        <p className="m-0 text-[8.5px] leading-tight wrap-break-word text-slate-600">
                            {businessAddress}
                        </p>
                    )}
                    <p className="m-0 mt-0.5 text-[9.5px] leading-tight font-bold wrap-break-word text-slate-900 uppercase">
                        {receiptTitle}
                    </p>
                </div>

                {/* Slip Metadata */}
                <div className="border-b border-dashed border-slate-400 py-1 text-[9px] leading-[1.2]">
                    <div className="flex justify-between gap-1">
                        <span className="shrink-0 text-slate-600">
                            {showBirTaxBreakdown ? 'Invoice:' : 'Order No:'}
                        </span>
                        <span className="text-right font-bold break-all">
                            {transaction.invoice_number}
                        </span>
                    </div>
                    <div className="flex justify-between gap-1">
                        <span className="shrink-0 text-slate-600">Date:</span>
                        <span className="text-right">
                            {new Date(
                                transaction.created_at || new Date(),
                            ).toLocaleString('en-US', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                            })}
                        </span>
                    </div>
                    <div className="flex justify-between gap-1">
                        <span className="shrink-0 text-slate-600">
                            Cashier:
                        </span>
                        <span className="truncate text-right font-semibold">
                            {transaction.cashier?.name || 'Cashier'}
                        </span>
                    </div>
                    <div className="flex justify-between gap-1">
                        <span className="shrink-0 text-slate-600">
                            Payment:
                        </span>
                        <span className="text-right font-bold text-emerald-700 uppercase">
                            {transaction.payment_method}
                        </span>
                    </div>
                    {transaction.payment_reference && (
                        <div className="flex justify-between gap-1">
                            <span className="shrink-0 text-slate-600">
                                Ref:
                            </span>
                            <span className="text-right font-mono break-all">
                                {transaction.payment_reference}
                            </span>
                        </div>
                    )}
                </div>

                {/* Customer SC / PWD Info (if discount applied) */}
                {transaction.customer_name && (
                    <div className="border-b border-dashed border-slate-400 py-1 text-[8.5px] leading-[1.2]">
                        <p className="m-0 font-bold text-slate-800 uppercase">
                            SC / PWD Details (RA 9994/10754)
                        </p>
                        <div className="flex justify-between gap-1">
                            <span className="shrink-0 text-slate-600">
                                Name:
                            </span>
                            <span className="text-right font-bold wrap-break-word">
                                {transaction.customer_name}
                            </span>
                        </div>
                        <div className="flex justify-between gap-1">
                            <span className="shrink-0 text-slate-600">
                                ID No:
                            </span>
                            <span className="text-right font-bold break-all">
                                {transaction.customer_id_number || 'N/A'}
                            </span>
                        </div>
                        {transaction.customer_booklet_number && (
                            <div className="flex justify-between gap-1">
                                <span className="shrink-0 text-slate-600">
                                    Booklet:
                                </span>
                                <span className="text-right break-all">
                                    {transaction.customer_booklet_number}
                                </span>
                            </div>
                        )}
                    </div>
                )}

                {/* Purchased Items */}
                <div className="border-b border-dashed border-slate-400 py-1">
                    <div className="flex justify-between border-b border-slate-300 pb-0.5 text-[8.5px] font-bold text-slate-600 uppercase">
                        <span>Item / Qty</span>
                        <span>Amount</span>
                    </div>

                    <div className="divide-y divide-dotted divide-slate-300 text-[9px] leading-[1.15]">
                        {transaction.items?.map((item, idx) => {
                            const lineGross = Number(
                                item.subtotal ?? item.total_amount ?? 0,
                            );
                            const lineDisc = Number(item.discount_amount || 0);
                            const isLineVatExempt =
                                orderDiscountTotal > 0 &&
                                vatReliefAmount > 0 &&
                                item.sc_pwd_discountable &&
                                lineDisc === 0;

                            return (
                                <div key={idx} className="py-0.5">
                                    <p className="m-0 font-bold wrap-break-word text-slate-950">
                                        {item.product?.generic_name
                                            ? `${item.product.generic_name} (${item.product.brand_name})`
                                            : item.product?.brand_name}
                                        {item.product?.dosage_strength
                                            ? ` ${item.product.dosage_strength}`
                                            : ''}
                                    </p>
                                    <div className="flex items-baseline justify-between gap-1 text-[8.5px] text-slate-700">
                                        <span>
                                            {item.quantity}{' '}
                                            {item.unit_of_measure?.short_code ||
                                                item.unit_of_measure?.name}{' '}
                                            @ ₱
                                            {Number(item.unit_price).toFixed(2)}
                                            {showBirTaxBreakdown
                                                ? ` (${item.is_vatable ? (isLineVatExempt ? 'VAT-Ex' : 'VAT') : 'Non-VAT'})`
                                                : ''}
                                        </span>
                                        <span className="shrink-0 font-mono text-[9.5px] font-bold text-slate-950">
                                            ₱{lineGross.toFixed(2)}
                                        </span>
                                    </div>
                                    {showDiscounts && lineDisc > 0 && (
                                        <div className="flex items-baseline justify-between gap-1 pl-2 text-[8.5px] font-semibold text-emerald-700">
                                            <span>Less Item Disc:</span>
                                            <span className="shrink-0 font-mono">
                                                -₱{lineDisc.toFixed(2)}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Amount Totals */}
                <div className="border-b border-dashed border-slate-400 py-1 text-[9.5px] leading-[1.2]">
                    {showDiscounts && hasDeductions && (
                        <div className="flex justify-between gap-1">
                            <span>Gross Subtotal:</span>
                            <span className="shrink-0 font-mono">
                                ₱{subtotal.toFixed(2)}
                            </span>
                        </div>
                    )}

                    {showDiscounts && itemDiscountTotal > 0 && (
                        <div className="flex justify-between gap-1 font-semibold text-emerald-700">
                            <span>Less Item Disc:</span>
                            <span className="shrink-0 font-mono">
                                -₱{itemDiscountTotal.toFixed(2)}
                            </span>
                        </div>
                    )}

                    {vatReliefAmount > 0 && (
                        <div className="flex justify-between gap-1 text-blue-700">
                            <span>Less 12% VAT Ex:</span>
                            <span className="shrink-0 font-mono">
                                -₱{vatReliefAmount.toFixed(2)}
                            </span>
                        </div>
                    )}

                    {showDiscounts && orderDiscountTotal > 0 && (
                        <div className="flex justify-between gap-1 font-semibold text-emerald-700">
                            <span>
                                {vatReliefAmount > 0 ||
                                Boolean(transaction.customer_name)
                                    ? 'Less SC/PWD Disc:'
                                    : 'Less Order Disc:'}
                            </span>
                            <span className="shrink-0 font-mono">
                                -₱{orderDiscountTotal.toFixed(2)}
                            </span>
                        </div>
                    )}

                    <div className="my-0.5 flex items-baseline justify-between gap-1 border-y border-slate-500 py-0.5 text-[10.5px] font-bold">
                        <span>TOTAL DUE:</span>
                        <span className="shrink-0 font-mono text-[11px]">
                            ₱{totalAmount.toFixed(2)}
                        </span>
                    </div>

                    <div className="flex justify-between gap-1">
                        <span>Tendered:</span>
                        <span className="shrink-0 font-mono font-semibold">
                            ₱{paidAmount.toFixed(2)}
                        </span>
                    </div>
                    <div className="flex justify-between gap-1 font-bold">
                        <span>Change Due:</span>
                        <span className="shrink-0 font-mono text-emerald-700">
                            ₱{changeAmount.toFixed(2)}
                        </span>
                    </div>
                </div>

                {/* Optional BIR Tax Breakdown */}
                {showBirTaxBreakdown && (
                    <div className="border-b border-dashed border-slate-400 py-1 text-[8.5px] leading-[1.2] text-slate-700">
                        <p className="m-0 font-bold text-slate-600 uppercase">
                            BIR Tax Summary:
                        </p>
                        <div className="flex justify-between gap-1">
                            <span>Vatable Sales:</span>
                            <span className="shrink-0 font-mono">
                                ₱{vatableSales.toFixed(2)}
                            </span>
                        </div>
                        <div className="flex justify-between gap-1">
                            <span>VAT-Exempt Sales:</span>
                            <span className="shrink-0 font-mono">
                                ₱{vatExemptSales.toFixed(2)}
                            </span>
                        </div>
                        <div className="flex justify-between gap-1">
                            <span>12% VAT:</span>
                            <span className="shrink-0 font-mono">
                                ₱{vatAmount.toFixed(2)}
                            </span>
                        </div>
                        <div className="flex justify-between gap-1">
                            <span>12% VAT Relief:</span>
                            <span className="shrink-0 font-mono">
                                ₱{vatReliefAmount.toFixed(2)}
                            </span>
                        </div>
                    </div>
                )}

                {/* Prescription Details (if applicable) */}
                {transaction.prescription && (
                    <div className="border-b border-dashed border-slate-400 py-1 text-[8.5px] leading-[1.2] text-slate-700">
                        <p className="m-0 font-bold text-slate-800 uppercase">
                            Rx Prescription Details
                        </p>
                        <div className="flex justify-between gap-1">
                            <span className="shrink-0">Physician:</span>
                            <span className="text-right font-bold wrap-break-word">
                                Dr. {transaction.prescription.doctor_name}
                            </span>
                        </div>
                        <div className="flex justify-between gap-1">
                            <span className="shrink-0">PRC Lic:</span>
                            <span className="text-right break-all">
                                {transaction.prescription.doctor_license_no}
                            </span>
                        </div>
                        <div className="flex justify-between gap-1">
                            <span className="shrink-0">Patient:</span>
                            <span className="text-right wrap-break-word">
                                {transaction.prescription.patient_name}
                            </span>
                        </div>
                    </div>
                )}

                {/* Footer Notice */}
                <div className="pt-1 text-center text-[8px] leading-tight text-slate-600">
                    <p className="m-0 font-bold text-slate-800">
                        THANK YOU FOR YOUR PATRONAGE!
                    </p>
                    {receiptFooterNote && (
                        <p className="m-0 wrap-break-word">
                            {receiptFooterNote}
                        </p>
                    )}
                    <p className="m-0 text-[7.5px]">
                        POS Software: {APPLICATION_FOOTER_NAME}
                    </p>
                </div>
            </div>
        </div>
    );
}
