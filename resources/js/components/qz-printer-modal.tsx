import React, { useCallback, useEffect, useState } from 'react';
import { Button, Modal, Radio, Segmented, Select, Tag, message } from 'antd';
import {
    CheckCircleFilled,
    CloseCircleFilled,
    DownloadOutlined,
    InboxOutlined,
    PrinterOutlined,
    ReloadOutlined,
    SafetyCertificateOutlined,
    ThunderboltFilled,
} from '@ant-design/icons';
import { useBusinessSettings } from '@/hooks/use-business-settings';
import { buildTestSlipEscPos, type CashDrawerPin } from '@/lib/escpos-58mm';
import {
    connectQz,
    downloadQzCertificate,
    getDefaultQzPrinter,
    getSavedBaudRate,
    getSavedConnectionType,
    getSavedDrawerKickMode,
    getSavedDrawerPin,
    getSavedPrinterName,
    getSavedPrintMode,
    getSavedSerialPort,
    isQzConnected,
    kickCashDrawer,
    listQzPrinters,
    listQzSerialPorts,
    pickBestThermalPrinter,
    printRawEscPos,
    setSavedBaudRate,
    setSavedConnectionType,
    setSavedDrawerKickMode,
    setSavedDrawerPin,
    setSavedPrinterName,
    setSavedPrintMode,
    setSavedSerialPort,
    type DrawerKickMode,
    type PrintMode,
    type QzConnectionType,
} from '@/lib/qz-printer';

interface QzPrinterModalProps {
    open: boolean;
    onClose: () => void;
    onSelectAndPrint?: (target: string) => void;
    onFallbackBrowserPrint?: () => void;
}

const BAUD_RATE_OPTIONS = [9600, 19200, 38400, 57600, 115200].map((b) => ({
    value: b,
    label: `${b} baud`,
}));

export default function QzPrinterModal({
    open,
    onClose,
    onSelectAndPrint,
    onFallbackBrowserPrint,
}: QzPrinterModalProps) {
    const { businessName } = useBusinessSettings();

    const [connected, setConnected] = useState<boolean>(isQzConnected());
    const [loadingDevices, setLoadingDevices] = useState<boolean>(false);
    const [testingPrint, setTestingPrint] = useState<boolean>(false);
    const [testingDrawer, setTestingDrawer] = useState<boolean>(false);
    const [downloadingCert, setDownloadingCert] = useState<boolean>(false);
    const [printers, setPrinters] = useState<string[]>([]);
    const [serialPorts, setSerialPorts] = useState<string[]>([]);

    const [printMode, setPrintMode] = useState<PrintMode>(getSavedPrintMode());
    const [connectionType, setConnectionType] = useState<QzConnectionType>(
        getSavedConnectionType(),
    );
    const [selectedPrinter, setSelectedPrinter] = useState<string>(
        getSavedPrinterName(),
    );
    const [selectedSerialPort, setSelectedSerialPort] =
        useState<string>(getSavedSerialPort());
    const [baudRate, setBaudRate] = useState<number>(getSavedBaudRate());
    const [drawerMode, setDrawerMode] = useState<DrawerKickMode>(
        getSavedDrawerKickMode(),
    );
    const [drawerPin, setDrawerPin] =
        useState<CashDrawerPin>(getSavedDrawerPin());

    const refreshQzStatus = useCallback(async () => {
        setLoadingDevices(true);
        try {
            const ok = await connectQz();
            setConnected(ok);

            if (!ok) {
                setPrinters([]);
                setSerialPorts([]);
                return;
            }

            const [foundPrinters, foundPorts] = await Promise.all([
                listQzPrinters(),
                listQzSerialPorts(),
            ]);

            setPrinters(foundPrinters);
            setSerialPorts(foundPorts);

            const savedPrinter = getSavedPrinterName();
            if (savedPrinter && foundPrinters.includes(savedPrinter)) {
                setSelectedPrinter(savedPrinter);
            } else {
                const def = await getDefaultQzPrinter();
                const auto = pickBestThermalPrinter(foundPrinters, def);
                if (auto) {
                    setSelectedPrinter(auto);
                    setSavedPrinterName(auto);
                }
            }

            const savedPort = getSavedSerialPort();
            if (savedPort && foundPorts.includes(savedPort)) {
                setSelectedSerialPort(savedPort);
            } else if (!savedPort && foundPorts.length === 1) {
                setSelectedSerialPort(foundPorts[0]);
                setSavedSerialPort(foundPorts[0]);
            }
        } finally {
            setLoadingDevices(false);
        }
    }, []);

    useEffect(() => {
        if (open) {
            setPrintMode(getSavedPrintMode());
            setConnectionType(getSavedConnectionType());
            setSelectedPrinter(getSavedPrinterName());
            setSelectedSerialPort(getSavedSerialPort());
            setBaudRate(getSavedBaudRate());
            setDrawerMode(getSavedDrawerKickMode());
            setDrawerPin(getSavedDrawerPin());
            void refreshQzStatus();
        }
    }, [open, refreshQzStatus]);

    const activeTarget =
        connectionType === 'serial' ? selectedSerialPort : selectedPrinter;

    const handleModeChange = (mode: PrintMode) => {
        setPrintMode(mode);
        setSavedPrintMode(mode);
    };

    const handleConnectionTypeChange = (nextType: QzConnectionType) => {
        setConnectionType(nextType);
        setSavedConnectionType(nextType);
    };

    const handlePrinterChange = (value: string) => {
        setSelectedPrinter(value);
        setSavedPrinterName(value);
    };

    const handleSerialPortChange = (value: string) => {
        setSelectedSerialPort(value);
        setSavedSerialPort(value);
    };

    const handleBaudChange = (value: number) => {
        setBaudRate(value);
        setSavedBaudRate(value);
    };

    const handleDrawerModeChange = (mode: DrawerKickMode) => {
        setDrawerMode(mode);
        setSavedDrawerKickMode(mode);
    };

    const handleDrawerPinChange = (pin: CashDrawerPin) => {
        setDrawerPin(pin);
        setSavedDrawerPin(pin);
    };

    const handleTestPrint = async () => {
        if (!activeTarget) {
            message.warning(
                connectionType === 'serial'
                    ? 'Please select a COM / USB-Serial port first.'
                    : 'Please select a USB or Bluetooth printer first.',
            );
            return;
        }
        setTestingPrint(true);
        try {
            const payload = buildTestSlipEscPos(activeTarget, businessName);
            const used = await printRawEscPos(
                payload,
                activeTarget,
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

    const handleTestDrawerKick = async () => {
        if (!activeTarget) {
            message.warning('Please select a printer or port first.');
            return;
        }
        setTestingDrawer(true);
        try {
            const used = await kickCashDrawer(activeTarget, drawerPin);
            message.success(
                `Drawer kick (Pin ${drawerPin}) sent to "${used}"!`,
            );
        } catch (err: unknown) {
            message.error(
                err instanceof Error ? err.message : 'Cash drawer kick failed.',
            );
        } finally {
            setTestingDrawer(false);
        }
    };

    const handleDownloadCertificate = async () => {
        setDownloadingCert(true);
        try {
            await downloadQzCertificate();
            message.success(
                'Downloaded override.crt — copy it to C:\\Program Files\\QZ Tray\\override.crt and restart QZ Tray.',
            );
        } catch (err: unknown) {
            message.error(
                err instanceof Error
                    ? err.message
                    : 'Failed to download QZ Tray certificate.',
            );
        } finally {
            setDownloadingCert(false);
        }
    };

    return (
        <Modal
            open={open}
            onCancel={onClose}
            footer={null}
            width={490}
            title={
                <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <PrinterOutlined className="text-emerald-600" />
                    <span>58mm Thermal Printer & Cash Drawer (QZ Tray)</span>
                </div>
            }
            destroyOnHidden
        >
            <div className="mt-2 space-y-3.5 text-xs">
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
                                    ? `${printers.length} printer(s) • ${serialPorts.length} COM port(s) detected`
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
                            icon={<ReloadOutlined spin={loadingDevices} />}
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
                        className="flex flex-col gap-1.5"
                    >
                        <Radio value="qz" className="items-start">
                            <span className="font-bold text-slate-900">
                                QZ Tray Direct ESC/POS (USB & Bluetooth){' '}
                                <Tag
                                    color="emerald"
                                    className="ml-1 text-[10px] font-bold uppercase"
                                >
                                    Recommended
                                </Tag>
                            </span>
                            <div className="text-[11px] text-slate-500">
                                Sends raw ESC/POS commands over USB or Bluetooth
                                with native hardware font & RJ11 drawer kick.
                            </div>
                        </Radio>
                        <Radio value="browser" className="items-start">
                            <span className="font-bold text-slate-900">
                                Browser Print Dialog Fallback
                            </span>
                            <div className="text-[11px] text-slate-500">
                                Standard browser print preview (no automatic
                                cash drawer kick).
                            </div>
                        </Radio>
                    </Radio.Group>
                </div>

                {/* 3. QZ Printer / Serial Connection Selector */}
                {printMode === 'qz' && (
                    <div className="space-y-2.5 rounded-xl border border-slate-200 p-3">
                        <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-700">
                                Connection Type
                            </span>
                            <Segmented
                                size="small"
                                value={connectionType}
                                onChange={(val) =>
                                    handleConnectionTypeChange(
                                        val as QzConnectionType,
                                    )
                                }
                                options={[
                                    {
                                        value: 'printer',
                                        label: 'Windows Printer (USB / BT)',
                                    },
                                    {
                                        value: 'serial',
                                        label: 'Direct COM / USB-Serial',
                                    },
                                ]}
                            />
                        </div>

                        {connectionType === 'printer' ? (
                            <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-semibold text-slate-600">
                                        Installed USB / Bluetooth Printer
                                    </span>
                                    {selectedPrinter && (
                                        <span className="font-mono text-[10px] text-emerald-700">
                                            Saved
                                        </span>
                                    )}
                                </div>
                                <Select
                                    showSearch
                                    loading={loadingDevices}
                                    value={selectedPrinter || undefined}
                                    onChange={handlePrinterChange}
                                    placeholder={
                                        connected
                                            ? 'Select your USB (POS-58 / XP-58) or Bluetooth printer...'
                                            : 'Connect QZ Tray to list printers'
                                    }
                                    disabled={!connected}
                                    className="w-full"
                                    options={printers.map((name) => ({
                                        value: name,
                                        label: name,
                                    }))}
                                />
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                                <div className="sm:col-span-7">
                                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                                        COM / USB-Serial Port
                                    </span>
                                    <Select
                                        showSearch
                                        loading={loadingDevices}
                                        value={selectedSerialPort || undefined}
                                        onChange={handleSerialPortChange}
                                        placeholder={
                                            connected
                                                ? 'Select COM port (e.g. COM3)...'
                                                : 'Connect QZ Tray first'
                                        }
                                        disabled={!connected}
                                        className="w-full"
                                        options={serialPorts.map((port) => ({
                                            value: port,
                                            label: port,
                                        }))}
                                    />
                                </div>
                                <div className="sm:col-span-5">
                                    <span className="mb-1 block text-[11px] font-semibold text-slate-600">
                                        Baud Rate
                                    </span>
                                    <Select
                                        value={baudRate}
                                        onChange={handleBaudChange}
                                        disabled={!connected}
                                        className="w-full"
                                        options={BAUD_RATE_OPTIONS}
                                    />
                                </div>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <div className="flex items-center gap-1.5">
                                <Button
                                    size="small"
                                    icon={<ThunderboltFilled />}
                                    loading={testingPrint}
                                    disabled={!connected || !activeTarget}
                                    onClick={() => void handleTestPrint()}
                                >
                                    Test 58mm Slip
                                </Button>
                                <Button
                                    size="small"
                                    icon={<InboxOutlined />}
                                    loading={testingDrawer}
                                    disabled={!connected || !activeTarget}
                                    onClick={() => void handleTestDrawerKick()}
                                >
                                    Test Drawer Kick
                                </Button>
                            </div>

                            {onSelectAndPrint && connected && activeTarget && (
                                <Button
                                    size="small"
                                    type="primary"
                                    icon={<PrinterOutlined />}
                                    onClick={() => {
                                        onSelectAndPrint(activeTarget);
                                        onClose();
                                    }}
                                    className="bg-emerald-600 font-bold hover:bg-emerald-500"
                                >
                                    Use & Print Now
                                </Button>
                            )}
                        </div>
                    </div>
                )}

                {/* 4. Cash Drawer Kick Configuration */}
                {printMode === 'qz' && (
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                        <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-800">
                                Auto Cash Drawer Kick (RJ11 / DK Port)
                            </span>
                            <Segmented
                                size="small"
                                value={drawerPin}
                                onChange={(val) =>
                                    handleDrawerPinChange(val as CashDrawerPin)
                                }
                                options={[
                                    { value: 2, label: 'Pin 2' },
                                    { value: 5, label: 'Pin 5' },
                                ]}
                            />
                        </div>

                        <Segmented
                            block
                            size="small"
                            value={drawerMode}
                            onChange={(val) =>
                                handleDrawerModeChange(val as DrawerKickMode)
                            }
                            options={[
                                {
                                    value: 'cash_only',
                                    label: 'Cash Sales Only',
                                },
                                { value: 'all', label: 'All Payments' },
                                { value: 'off', label: 'Off' },
                            ]}
                        />
                        <p className="m-0 text-[10.5px] text-slate-500">
                            Automatically pops the cash drawer after printing on
                            Cashier POS (never triggered on Admin reprints).
                        </p>
                    </div>
                )}

                {/* 5. One-Time Silent Trust Certificate Helper */}
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-2.5">
                    <div className="flex items-start justify-between gap-3">
                        <div className="space-y-0.5">
                            <p className="m-0 flex items-center gap-1.5 font-bold text-emerald-900">
                                <SafetyCertificateOutlined className="text-emerald-600" />
                                <span>
                                    Enable Silent Trust (One-Time Setup)
                                </span>
                            </p>
                            <p className="m-0 text-[10.5px] leading-snug text-emerald-800/80">
                                Save as{' '}
                                <strong>
                                    C:\Program Files\QZ Tray\override.crt
                                </strong>
                                , restart QZ Tray, then check{' '}
                                <strong>Remember this decision</strong> &rarr;{' '}
                                <strong>Allow</strong> once.
                            </p>
                        </div>
                        <Button
                            size="small"
                            icon={<DownloadOutlined />}
                            loading={downloadingCert}
                            onClick={() => void handleDownloadCertificate()}
                            className="shrink-0 font-semibold"
                        >
                            override.crt
                        </Button>
                    </div>
                </div>

                {/* Footer Actions */}
                <div className="flex items-center justify-between border-t border-slate-200 pt-2">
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
