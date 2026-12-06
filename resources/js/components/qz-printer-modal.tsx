import React, { useCallback, useEffect, useState } from 'react';
import { Button, Modal, Radio, Select, Tag, message } from 'antd';
import {
    CheckCircleFilled,
    CloseCircleFilled,
    DownloadOutlined,
    PrinterOutlined,
    ReloadOutlined,
    SafetyCertificateOutlined,
    ThunderboltFilled,
} from '@ant-design/icons';
import { useBusinessSettings } from '@/hooks/use-business-settings';
import { buildTestSlipEscPos } from '@/lib/escpos-58mm';
import {
    connectQz,
    getDefaultQzPrinter,
    getSavedPrinterName,
    getSavedPrintMode,
    isQzConnected,
    listQzPrinters,
    pickBestThermalPrinter,
    printRawEscPos,
    setSavedPrinterName,
    setSavedPrintMode,
    type PrintMode,
} from '@/lib/qz-printer';

interface QzPrinterModalProps {
    open: boolean;
    onClose: () => void;
    onSelectAndPrint?: (printerName: string) => void;
    onFallbackBrowserPrint?: () => void;
}

export default function QzPrinterModal({
    open,
    onClose,
    onSelectAndPrint,
    onFallbackBrowserPrint,
}: QzPrinterModalProps) {
    const { businessName } = useBusinessSettings();

    const [connected, setConnected] = useState<boolean>(isQzConnected());
    const [loadingPrinters, setLoadingPrinters] = useState<boolean>(false);
    const [testingPrint, setTestingPrint] = useState<boolean>(false);
    const [printers, setPrinters] = useState<string[]>([]);
    const [selectedPrinter, setSelectedPrinter] = useState<string>(
        getSavedPrinterName(),
    );
    const [printMode, setPrintMode] = useState<PrintMode>(getSavedPrintMode());

    const refreshQzStatus = useCallback(async () => {
        setLoadingPrinters(true);
        try {
            const ok = await connectQz();
            setConnected(ok);

            if (!ok) {
                setPrinters([]);
                return;
            }

            const found = await listQzPrinters();
            setPrinters(found);

            const saved = getSavedPrinterName();
            if (saved && found.includes(saved)) {
                setSelectedPrinter(saved);
            } else {
                const def = await getDefaultQzPrinter();
                const auto = pickBestThermalPrinter(found, def);
                if (auto) {
                    setSelectedPrinter(auto);
                    setSavedPrinterName(auto);
                }
            }
        } finally {
            setLoadingPrinters(false);
        }
    }, []);

    useEffect(() => {
        if (open) {
            setSelectedPrinter(getSavedPrinterName());
            setPrintMode(getSavedPrintMode());
            void refreshQzStatus();
        }
    }, [open, refreshQzStatus]);

    const handleModeChange = (mode: PrintMode) => {
        setPrintMode(mode);
        setSavedPrintMode(mode);
    };

    const handlePrinterChange = (value: string) => {
        setSelectedPrinter(value);
        setSavedPrinterName(value);
    };

    const handleTestPrint = async () => {
        if (!selectedPrinter) {
            message.warning('Please select a printer first.');
            return;
        }
        setTestingPrint(true);
        try {
            const payload = buildTestSlipEscPos(selectedPrinter, businessName);
            const used = await printRawEscPos(
                payload,
                selectedPrinter,
                'SamPOS 58mm Test Slip',
            );
            message.success(`Test slip sent to "${used}"!`);
        } catch (err: unknown) {
            message.error(
                err instanceof Error ? err.message : 'Test print failed.',
            );
        } finally {
            setTestingPrint(false);
        }
    };

    return (
        <Modal
            open={open}
            onCancel={onClose}
            footer={null}
            width={460}
            title={
                <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <PrinterOutlined className="text-emerald-600" />
                    <span>58mm Thermal Printer Setup (QZ Tray)</span>
                </div>
            }
            destroyOnHidden
        >
            <div className="mt-2 space-y-4 text-xs">
                {/* 1. QZ Tray Connection Status */}
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                    <div className="flex items-center gap-2">
                        {connected ? (
                            <CheckCircleFilled className="text-base text-emerald-600" />
                        ) : (
                            <CloseCircleFilled className="text-base text-amber-500" />
                        )}
                        <div>
                            <p className="m-0 font-bold text-slate-800">
                                QZ Tray Desktop Bridge
                            </p>
                            <p className="m-0 text-[11px] text-slate-500">
                                {connected
                                    ? `${printers.length} Windows/Bluetooth printer(s) ready`
                                    : 'Ensure QZ Tray is running in your Windows tray'}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                        <Tag
                            color={connected ? 'success' : 'warning'}
                            className="m-0 font-bold uppercase"
                        >
                            {connected ? 'Connected' : 'Offline'}
                        </Tag>
                        <Button
                            size="small"
                            icon={<ReloadOutlined spin={loadingPrinters} />}
                            onClick={() => void refreshQzStatus()}
                        />
                    </div>
                </div>

                {/* 2. Print Engine Mode */}
                <div className="space-y-1.5">
                    <p className="m-0 font-semibold text-slate-700">
                        Printing Method
                    </p>
                    <Radio.Group
                        value={printMode}
                        onChange={(e) =>
                            handleModeChange(e.target.value as PrintMode)
                        }
                        className="flex flex-col gap-2"
                    >
                        <Radio value="qz" className="items-start">
                            <span className="font-bold text-slate-900">
                                QZ Tray Direct ESC/POS{' '}
                                <Tag
                                    color="emerald"
                                    className="ml-1 text-[10px] font-bold uppercase"
                                >
                                    Recommended
                                </Tag>
                            </span>
                            <div className="text-[11px] text-slate-500">
                                Sends ~500-byte raw ESC/POS text—sharp built-in
                                font, smooth single Bluetooth roll, no print
                                dialog.
                            </div>
                        </Radio>
                        <Radio value="browser" className="items-start">
                            <span className="font-bold text-slate-900">
                                Browser Print Dialog Fallback
                            </span>
                            <div className="text-[11px] text-slate-500">
                                Uses standard browser print preview when QZ Tray
                                is unavailable.
                            </div>
                        </Radio>
                    </Radio.Group>
                </div>

                {/* 3. Target Printer Selector */}
                {printMode === 'qz' && (
                    <div className="space-y-2 rounded-xl border border-slate-200 p-3">
                        <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-700">
                                Target 58mm Printer (Windows / Bluetooth)
                            </span>
                            {selectedPrinter && (
                                <span className="font-mono text-[10px] text-emerald-700">
                                    Saved
                                </span>
                            )}
                        </div>

                        <Select
                            showSearch
                            loading={loadingPrinters}
                            value={selectedPrinter || undefined}
                            onChange={handlePrinterChange}
                            placeholder={
                                connected
                                    ? 'Select your paired 58mm printer...'
                                    : 'Connect QZ Tray to list printers'
                            }
                            disabled={!connected}
                            className="w-full"
                            options={printers.map((name) => ({
                                value: name,
                                label: name,
                            }))}
                        />

                        <div className="flex items-center justify-between gap-2 pt-1">
                            <Button
                                size="small"
                                icon={<ThunderboltFilled />}
                                loading={testingPrint}
                                disabled={!connected || !selectedPrinter}
                                onClick={() => void handleTestPrint()}
                            >
                                Print 58mm Test Slip
                            </Button>

                            {onSelectAndPrint &&
                                connected &&
                                selectedPrinter && (
                                    <Button
                                        size="small"
                                        type="primary"
                                        icon={<PrinterOutlined />}
                                        onClick={() => {
                                            onSelectAndPrint(selectedPrinter);
                                            onClose();
                                        }}
                                        className="bg-emerald-600 font-bold hover:bg-emerald-500"
                                    >
                                        Use Printer & Print Now
                                    </Button>
                                )}
                        </div>
                    </div>
                )}

                {/* 4. One-Time Silent Trust Certificate Helper */}
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3">
                    <div className="flex items-start justify-between gap-3">
                        <div className="space-y-0.5">
                            <p className="m-0 flex items-center gap-1.5 font-bold text-emerald-900">
                                <SafetyCertificateOutlined className="text-emerald-600" />
                                <span>
                                    Skip &ldquo;Allow&rdquo; Popup (One-Time
                                    Setup)
                                </span>
                            </p>
                            <p className="m-0 text-[11px] leading-snug text-emerald-800/80">
                                Download this certificate once, then open{' '}
                                <strong>
                                    QZ Tray &rarr; Advanced &rarr; Site Manager
                                    &rarr; + (Browse)
                                </strong>{' '}
                                and import it so silent 1-click printing stays
                                trusted forever.
                            </p>
                        </div>
                        <a href="/qz/certificate/download" className="shrink-0">
                            <Button
                                size="small"
                                icon={<DownloadOutlined />}
                                className="font-semibold"
                            >
                                .crt
                            </Button>
                        </a>
                    </div>
                </div>

                {/* Footer Actions */}
                <div className="flex items-center justify-between border-t border-slate-200 pt-2.5">
                    {onFallbackBrowserPrint ? (
                        <Button
                            size="small"
                            onClick={() => {
                                onClose();
                                onFallbackBrowserPrint();
                            }}
                        >
                            Print via Browser Instead
                        </Button>
                    ) : (
                        <span />
                    )}

                    <Button
                        type="primary"
                        onClick={onClose}
                        className="bg-emerald-600 font-bold hover:bg-emerald-500"
                    >
                        Done
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
