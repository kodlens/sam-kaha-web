import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Tooltip, message } from 'antd';
import {
    PrinterOutlined,
    SettingOutlined,
    CheckCircleOutlined,
    WarningOutlined,
    CloseCircleOutlined,
} from '@ant-design/icons';
import QzPrinterModal from '@/components/qz-printer-modal';
import ThermalPrintStyles from '@/components/thermal-print-styles';
import {
    APPLICATION_FOOTER_NAME,
    useBusinessSettings,
} from '@/hooks/use-business-settings';
import { buildShiftReadingEscPos } from '@/lib/escpos-58mm';
import {
    QzPrintError,
    getSavedPrintMode,
    printRawEscPos,
} from '@/lib/qz-printer';
import { printThermalElement } from '@/lib/thermal-print';
import type { CashierShift } from '@/types/pharmacy';

interface ShiftReadingSlipProps {
    shift: CashierShift;
    type?: 'X-Reading' | 'Z-Reading';
    onPrint?: () => void;
    onPrinted?: () => void;
    autoFocusPrint?: boolean;
}

export default function ShiftReadingSlip({
    shift,
    type = shift.status === 'open' ? 'X-Reading' : 'Z-Reading',
    onPrint,
    onPrinted,
    autoFocusPrint = true,
}: ShiftReadingSlipProps) {
    const slipRef = useRef<HTMLDivElement>(null);
    const printButtonRef = useRef<HTMLButtonElement>(null);
    const [isPrinting, setIsPrinting] = useState(false);
    const [isPrinterModalOpen, setIsPrinterModalOpen] = useState(false);
    const [pendingPrintAfterSelect, setPendingPrintAfterSelect] =
        useState(false);

    const { businessName, businessTagline, businessAddress, tinNumber } =
        useBusinessSettings();

    const executeBrowserPrint = useCallback(() => {
        printThermalElement(slipRef.current, `${type} #${shift.id}`);
        window.setTimeout(() => {
            onPrinted?.();
        }, 120);
    }, [onPrinted, shift.id, type]);

    const executeQzPrint = useCallback(
        async (explicitPrinter?: string) => {
            setIsPrinting(true);
            try {
                const payload = buildShiftReadingEscPos(shift, type, {
                    businessName,
                    businessTagline,
                    businessAddress,
                    tinNumber,
                });
                const usedPrinter = await printRawEscPos(
                    payload,
                    explicitPrinter,
                    `${type} #${shift.id}`,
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
            onPrinted,
            shift,
            tinNumber,
            type,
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

    const openingFloat = Number(shift.opening_float || 0);
    const cashSales = Number(shift.cash_sales_total || 0);
    const nonCashSales = Number(shift.non_cash_sales_total || 0);
    const grossSales = cashSales + nonCashSales;
    const cashDrops = Number(shift.cash_drops_total || 0);
    const expectedCash = Number(
        shift.expected_cash ?? openingFloat + cashSales - cashDrops,
    );
    const closingCash =
        shift.closing_cash !== null && shift.closing_cash !== undefined
            ? Number(shift.closing_cash)
            : null;
    const cashDiff =
        shift.cash_difference !== null && shift.cash_difference !== undefined
            ? Number(shift.cash_difference)
            : null;

    const diffStatus =
        cashDiff === null
            ? 'in_progress'
            : Math.abs(cashDiff) < 0.01
              ? 'balanced'
              : cashDiff > 0
                ? 'overage'
                : 'shortage';

    return (
        <div className="thermal-slip-wrapper flex flex-col items-center">
            <ThermalPrintStyles />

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
                    className="bg-emerald-600 font-semibold hover:bg-emerald-500"
                >
                    Print Thermal Slip (58mm)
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

            {/* 58mm Borderless Thermal Shift Reading Slip Container */}
            <div
                ref={slipRef}
                id="printable-shift-slip"
                className="w-full max-w-[58mm] bg-white px-1.5 py-1 font-mono text-[9.5px] leading-[1.15] text-slate-950 selection:bg-emerald-100"
            >
                {/* Header */}
                <div className="border-b border-dashed border-slate-400 pb-1 text-center">
                    <p className="m-0 text-[11px] leading-tight font-bold tracking-tight break-words uppercase">
                        {businessName}
                    </p>
                    {businessTagline && (
                        <p className="m-0 text-[8.5px] leading-tight break-words text-slate-700">
                            {businessTagline}
                        </p>
                    )}
                    {tinNumber && (
                        <p className="m-0 text-[8.5px] leading-tight break-words text-slate-600">
                            TIN: {tinNumber}
                        </p>
                    )}
                    {businessAddress && (
                        <p className="m-0 text-[8.5px] leading-tight break-words text-slate-600">
                            {businessAddress}
                        </p>
                    )}
                    <p className="m-0 mt-0.5 text-[10px] leading-tight font-bold text-slate-950 uppercase">
                        OFFICIAL {type.toUpperCase()}
                    </p>
                    <p className="m-0 text-[8.5px] leading-tight text-slate-600">
                        {type === 'Z-Reading'
                            ? 'FINAL SHIFT SUMMARY REPORT'
                            : 'INTERIM SHIFT READING'}
                    </p>
                </div>

                {/* Shift Metadata */}
                <div className="border-b border-dashed border-slate-400 py-1 text-[9px] leading-[1.2]">
                    <div className="flex justify-between gap-1">
                        <span className="shrink-0 text-slate-600">
                            Shift No:
                        </span>
                        <span className="text-right font-bold">
                            #{shift.id}
                        </span>
                    </div>
                    <div className="flex justify-between gap-1">
                        <span className="shrink-0 text-slate-600">
                            Terminal:
                        </span>
                        <span className="text-right font-bold">
                            {shift.device_terminal_id || 'TERM-01'}
                        </span>
                    </div>
                    <div className="flex justify-between gap-1">
                        <span className="shrink-0 text-slate-600">
                            Cashier:
                        </span>
                        <span className="truncate text-right font-bold">
                            {shift.cashier?.name || 'Cashier'}
                        </span>
                    </div>
                    <div className="flex justify-between gap-1">
                        <span className="shrink-0 text-slate-600">Status:</span>
                        <span
                            className={`text-right font-bold uppercase ${shift.status === 'open' ? 'text-emerald-700' : 'text-blue-700'}`}
                        >
                            {shift.status}
                        </span>
                    </div>
                    <div className="flex justify-between gap-1">
                        <span className="shrink-0 text-slate-600">Opened:</span>
                        <span className="text-right">
                            {new Date(shift.opened_at).toLocaleString('en-US', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                            })}
                        </span>
                    </div>
                    {shift.closed_at && (
                        <div className="flex justify-between gap-1">
                            <span className="shrink-0 text-slate-600">
                                Closed:
                            </span>
                            <span className="text-right">
                                {new Date(shift.closed_at).toLocaleString(
                                    'en-US',
                                    {
                                        dateStyle: 'short',
                                        timeStyle: 'short',
                                    },
                                )}
                            </span>
                        </div>
                    )}
                </div>

                {/* Sales Breakdown */}
                <div className="border-b border-dashed border-slate-400 py-1 text-[9px] leading-[1.2]">
                    <p className="m-0 text-[8.5px] font-bold tracking-wide text-slate-600 uppercase">
                        Sales Activity
                    </p>
                    <div className="flex justify-between gap-1">
                        <span>(+) Cash Sales:</span>
                        <span className="shrink-0 font-bold">
                            ₱
                            {cashSales.toLocaleString('en-PH', {
                                minimumFractionDigits: 2,
                            })}
                        </span>
                    </div>
                    <div className="flex justify-between gap-1">
                        <span>(+) Non-Cash:</span>
                        <span className="shrink-0 font-bold">
                            ₱
                            {nonCashSales.toLocaleString('en-PH', {
                                minimumFractionDigits: 2,
                            })}
                        </span>
                    </div>
                    <div className="mt-0.5 flex justify-between gap-1 border-t border-dotted border-slate-400 pt-0.5 text-[9.5px] font-bold">
                        <span>Gross Sales:</span>
                        <span className="shrink-0">
                            ₱
                            {grossSales.toLocaleString('en-PH', {
                                minimumFractionDigits: 2,
                            })}
                        </span>
                    </div>
                </div>

                {/* Cash Drawer Flow */}
                <div className="border-b border-dashed border-slate-400 py-1 text-[9px] leading-[1.2]">
                    <p className="m-0 text-[8.5px] font-bold tracking-wide text-slate-600 uppercase">
                        Drawer Reconciliation
                    </p>
                    <div className="flex justify-between gap-1">
                        <span>(+) Opening Float:</span>
                        <span className="shrink-0 font-semibold">
                            ₱
                            {openingFloat.toLocaleString('en-PH', {
                                minimumFractionDigits: 2,
                            })}
                        </span>
                    </div>
                    <div className="flex justify-between gap-1">
                        <span>(+) Cash Collected:</span>
                        <span className="shrink-0 font-semibold">
                            ₱
                            {cashSales.toLocaleString('en-PH', {
                                minimumFractionDigits: 2,
                            })}
                        </span>
                    </div>
                    <div className="flex justify-between gap-1 text-red-600">
                        <span>(-) Cash Drops:</span>
                        <span className="shrink-0 font-semibold">
                            -₱
                            {cashDrops.toLocaleString('en-PH', {
                                minimumFractionDigits: 2,
                            })}
                        </span>
                    </div>
                    <div className="mt-0.5 flex justify-between gap-1 border-t border-dotted border-slate-400 pt-0.5 text-[9.5px] font-bold">
                        <span>Expected Cash:</span>
                        <span className="shrink-0">
                            ₱
                            {expectedCash.toLocaleString('en-PH', {
                                minimumFractionDigits: 2,
                            })}
                        </span>
                    </div>
                    {closingCash !== null && (
                        <div className="flex justify-between gap-1 text-[9.5px] font-bold">
                            <span>Counted Cash:</span>
                            <span className="shrink-0">
                                ₱
                                {closingCash.toLocaleString('en-PH', {
                                    minimumFractionDigits: 2,
                                })}
                            </span>
                        </div>
                    )}
                </div>

                {/* Discrepancy Status */}
                {closingCash !== null && cashDiff !== null && (
                    <div className="border-b border-dashed border-slate-400 py-1 text-center leading-tight">
                        <div className="flex items-center justify-between gap-1 text-[9.5px] font-bold">
                            <span>Variance:</span>
                            <span
                                className={`shrink-0 text-[10.5px] ${
                                    diffStatus === 'balanced'
                                        ? 'text-emerald-700'
                                        : diffStatus === 'overage'
                                          ? 'text-amber-700'
                                          : 'text-red-700'
                                }`}
                            >
                                {cashDiff > 0
                                    ? `+₱${cashDiff.toFixed(2)}`
                                    : `₱${cashDiff.toFixed(2)}`}
                            </span>
                        </div>
                        <div className="text-[8.5px]">
                            {diffStatus === 'balanced' && (
                                <span className="flex items-center justify-center gap-1 font-bold text-emerald-700">
                                    <CheckCircleOutlined /> DRAWER BALANCED
                                </span>
                            )}
                            {diffStatus === 'overage' && (
                                <span className="flex items-center justify-center gap-1 font-bold text-amber-700">
                                    <WarningOutlined /> OVERAGE (+₱
                                    {cashDiff.toFixed(2)})
                                </span>
                            )}
                            {diffStatus === 'shortage' && (
                                <span className="flex items-center justify-center gap-1 font-bold text-red-700">
                                    <CloseCircleOutlined /> SHORTAGE (-₱
                                    {Math.abs(cashDiff).toFixed(2)})
                                </span>
                            )}
                        </div>
                    </div>
                )}

                {/* Denomination Breakdown (if provided) */}
                {shift.denomination_breakdown &&
                    Object.keys(shift.denomination_breakdown).length > 0 && (
                        <div className="border-b border-dashed border-slate-400 py-1 text-[8.5px] leading-[1.2]">
                            <p className="m-0 font-bold text-slate-600 uppercase">
                                Counted Denominations:
                            </p>
                            <div className="grid grid-cols-2 gap-x-2 gap-y-0 text-slate-700">
                                {Object.entries(
                                    shift.denomination_breakdown,
                                ).map(([denom, count]) => {
                                    if (Number(count) <= 0) return null;
                                    return (
                                        <div
                                            key={denom}
                                            className="flex justify-between gap-1"
                                        >
                                            <span>₱{denom}:</span>
                                            <span className="font-bold">
                                                {count}{' '}
                                                {denom === 'coins'
                                                    ? 'PHP'
                                                    : 'pcs'}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                {/* Cash Drops Detail (if any) */}
                {shift.cash_drops && shift.cash_drops.length > 0 && (
                    <div className="border-b border-dashed border-slate-400 py-1 text-[8.5px] leading-[1.2]">
                        <p className="m-0 font-bold text-slate-600 uppercase">
                            Drops / Disbursements:
                        </p>
                        {shift.cash_drops.map((drop) => (
                            <div
                                key={drop.id}
                                className="border-b border-dotted border-slate-300 py-0.5"
                            >
                                <div className="flex justify-between gap-1 font-bold">
                                    <span className="truncate capitalize">
                                        {drop.type.replace(/_/g, ' ')}
                                    </span>
                                    <span className="shrink-0">
                                        ₱{Number(drop.amount).toFixed(2)}
                                    </span>
                                </div>
                                <p className="m-0 break-words text-slate-600 italic">
                                    {drop.reason}
                                </p>
                            </div>
                        ))}
                    </div>
                )}

                {/* Signatures */}
                <div className="space-y-4 pt-3.5 pb-1 text-[8.5px] leading-tight">
                    <div>
                        <div className="mx-auto w-4/5 border-b border-slate-500" />
                        <p className="m-0 mt-0.5 text-center text-slate-600">
                            Cashier Signature
                        </p>
                    </div>
                    <div>
                        <div className="mx-auto w-4/5 border-b border-slate-500" />
                        <p className="m-0 mt-0.5 text-center text-slate-600">
                            Pharmacist / Supervisor
                        </p>
                    </div>
                </div>

                {/* Footer Notice */}
                <div className="border-t border-dashed border-slate-400 pt-1 text-center text-[8px] leading-tight text-slate-600">
                    <p className="m-0">
                        System Generated • {APPLICATION_FOOTER_NAME}
                    </p>
                </div>
            </div>
        </div>
    );
}
