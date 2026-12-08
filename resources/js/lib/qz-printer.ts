import qz from 'qz-tray';
import { buildCsrfHeaders } from '@/lib/csrf';
import {
    buildCashDrawerKickEscPos,
    type CashDrawerPin,
} from '@/lib/escpos-58mm';

export type PrintMode = 'qz' | 'browser';
export type QzConnectionType = 'printer' | 'serial';
export type DrawerKickMode = 'cash_only' | 'all' | 'off';

const STORAGE_PRINTER_KEY = 'sampos.qz_printer_name';
const STORAGE_MODE_KEY = 'sampos.print_mode';
const STORAGE_CONN_TYPE_KEY = 'sampos.qz_connection_type';
const STORAGE_SERIAL_PORT_KEY = 'sampos.qz_serial_port';
const STORAGE_SERIAL_BAUD_KEY = 'sampos.qz_serial_baud';
const STORAGE_DRAWER_MODE_KEY = 'sampos.drawer_kick_mode';
const STORAGE_DRAWER_PIN_KEY = 'sampos.drawer_kick_pin';

const VIRTUAL_PRINTER_PATTERN =
    /microsoft print to pdf|xps document writer|onenote|fax|send to/i;
const THERMAL_PRINTER_HINT =
    /usb|epson|star|bixolon|hprt|rongta|munbyn|generic|58|80|pos|thermal|receipt|xp-|pt-|mpt|goojprt|xprinter|bluetooth|bt|rp58|zj-58/i;

let securityConfigured = false;
let connectingPromise: Promise<boolean> | null = null;

function notifySettingsChanged(): void {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sampos:qz-settings-changed'));
    }
}

function resolveQzUrl(
    endpoint: '/qz/certificate' | '/qz/certificate/download' | '/qz/sign',
): string {
    if (typeof window === 'undefined') return endpoint;
    const match = window.location.pathname.match(
        /^(.*?)(?:\/(?:cashier|admin|settings|dashboard)(?:\/|$))/,
    );
    const basePrefix = match?.[1] ?? '';
    return `${basePrefix}${endpoint}`;
}

export async function downloadQzCertificate(): Promise<void> {
    const res = await fetch(resolveQzUrl('/qz/certificate'), {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'text/plain' },
    });

    if (!res.ok) {
        throw new Error(
            `Unable to download QZ certificate (HTTP ${res.status}).`,
        );
    }

    const certPem = (await res.text()).trim();
    if (!certPem.includes('-----BEGIN CERTIFICATE-----')) {
        throw new Error('Server did not return a valid PEM X.509 certificate.');
    }

    const blob = new Blob([`${certPem}\n`], {
        type: 'application/x-x509-ca-cert',
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'override.crt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

function ensureQzSecurity(): void {
    if (securityConfigured || typeof window === 'undefined') return;
    securityConfigured = true;

    qz.security.setCertificatePromise((resolve) => {
        fetch(resolveQzUrl('/qz/certificate'), {
            method: 'GET',
            credentials: 'same-origin',
            headers: { Accept: 'text/plain' },
        })
            .then((res) => (res.ok ? res.text() : ''))
            .then((cert) => {
                if (cert && cert.includes('BEGIN CERTIFICATE')) {
                    resolve(cert);
                } else {
                    resolve();
                }
            })
            .catch(() => resolve());
    });

    qz.security.setSignatureAlgorithm('SHA512');

    qz.security.setSignaturePromise((toSign: string) => (resolve) => {
        fetch(resolveQzUrl('/qz/sign'), {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'text/plain',
                'X-Requested-With': 'XMLHttpRequest',
                ...buildCsrfHeaders(),
            },
            body: JSON.stringify({ toSign }),
        })
            .then((res) => (res.ok ? res.text() : ''))
            .then((sig) => {
                if (sig && sig.trim() !== '') {
                    resolve(sig.trim());
                } else {
                    resolve();
                }
            })
            .catch(() => resolve());
    });
}

export function getSavedPrinterName(): string {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(STORAGE_PRINTER_KEY)?.trim() || '';
}

export function setSavedPrinterName(printerName: string): void {
    if (typeof window === 'undefined') return;
    const trimmed = printerName.trim();
    if (trimmed) {
        window.localStorage.setItem(STORAGE_PRINTER_KEY, trimmed);
    } else {
        window.localStorage.removeItem(STORAGE_PRINTER_KEY);
    }
    notifySettingsChanged();
}

export function getSavedPrintMode(): PrintMode {
    if (typeof window === 'undefined') return 'qz';
    const raw = window.localStorage.getItem(STORAGE_MODE_KEY);
    return raw === 'browser' ? 'browser' : 'qz';
}

export function setSavedPrintMode(mode: PrintMode): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_MODE_KEY, mode);
    notifySettingsChanged();
}

export function getSavedConnectionType(): QzConnectionType {
    if (typeof window === 'undefined') return 'printer';
    const raw = window.localStorage.getItem(STORAGE_CONN_TYPE_KEY);
    return raw === 'serial' ? 'serial' : 'printer';
}

export function setSavedConnectionType(type: QzConnectionType): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_CONN_TYPE_KEY, type);
    notifySettingsChanged();
}

export function getSavedSerialPort(): string {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(STORAGE_SERIAL_PORT_KEY)?.trim() || '';
}

export function setSavedSerialPort(port: string): void {
    if (typeof window === 'undefined') return;
    const trimmed = port.trim();
    if (trimmed) {
        window.localStorage.setItem(STORAGE_SERIAL_PORT_KEY, trimmed);
    } else {
        window.localStorage.removeItem(STORAGE_SERIAL_PORT_KEY);
    }
    notifySettingsChanged();
}

export function getSavedBaudRate(): number {
    if (typeof window === 'undefined') return 9600;
    const parsed = Number(
        window.localStorage.getItem(STORAGE_SERIAL_BAUD_KEY) || 9600,
    );
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 9600;
}

export function setSavedBaudRate(baudRate: number): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_SERIAL_BAUD_KEY, String(baudRate));
    notifySettingsChanged();
}

export function getSavedDrawerKickMode(): DrawerKickMode {
    if (typeof window === 'undefined') return 'cash_only';
    const raw = window.localStorage.getItem(STORAGE_DRAWER_MODE_KEY);
    if (raw === 'all' || raw === 'off' || raw === 'cash_only') {
        return raw;
    }
    return 'cash_only';
}

export function setSavedDrawerKickMode(mode: DrawerKickMode): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_DRAWER_MODE_KEY, mode);
    notifySettingsChanged();
}

export function getSavedDrawerPin(): CashDrawerPin {
    if (typeof window === 'undefined') return 2;
    return window.localStorage.getItem(STORAGE_DRAWER_PIN_KEY) === '5' ? 5 : 2;
}

export function setSavedDrawerPin(pin: CashDrawerPin): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_DRAWER_PIN_KEY, String(pin));
    notifySettingsChanged();
}

export function shouldKickDrawerForPayment(paymentMethod?: string): boolean {
    const mode = getSavedDrawerKickMode();
    if (mode === 'off') return false;
    if (mode === 'all') return true;
    return (paymentMethod || 'cash').toLowerCase() === 'cash';
}

export function getActiveQzTargetLabel(): string {
    if (getSavedPrintMode() !== 'qz') return '';
    if (getSavedConnectionType() === 'serial') {
        const port = getSavedSerialPort();
        return port ? `${port} (${getSavedBaudRate()} baud)` : '';
    }
    return getSavedPrinterName();
}

export function isQzConnected(): boolean {
    try {
        return qz.websocket.isActive();
    } catch {
        return false;
    }
}

export async function connectQz(): Promise<boolean> {
    ensureQzSecurity();

    if (isQzConnected()) {
        return true;
    }

    if (connectingPromise) {
        return connectingPromise;
    }

    connectingPromise = qz.websocket
        .connect({ retries: 1, delay: 0.4 })
        .then(() => true)
        .catch(() => false)
        .finally(() => {
            connectingPromise = null;
        });

    return connectingPromise;
}

export async function listQzPrinters(): Promise<string[]> {
    const connected = await connectQz();
    if (!connected) {
        return [];
    }

    const result = await qz.printers.find();
    if (Array.isArray(result)) {
        return result;
    }
    return result ? [result] : [];
}

export async function listQzSerialPorts(): Promise<string[]> {
    const connected = await connectQz();
    if (!connected) {
        return [];
    }

    try {
        const ports = await qz.serial.findPorts();
        return Array.isArray(ports) ? ports : [];
    } catch {
        return [];
    }
}

export async function getDefaultQzPrinter(): Promise<string | null> {
    const connected = await connectQz();
    if (!connected) return null;
    try {
        const def = await qz.printers.getDefault();
        return def ? String(def) : null;
    } catch {
        return null;
    }
}

export function pickBestThermalPrinter(
    printers: string[],
    defaultPrinter?: string | null,
): string {
    if (printers.length === 0) return '';

    const thermalMatch = printers.find((p) => THERMAL_PRINTER_HINT.test(p));
    if (thermalMatch) return thermalMatch;

    if (
        defaultPrinter &&
        printers.includes(defaultPrinter) &&
        !VIRTUAL_PRINTER_PATTERN.test(defaultPrinter)
    ) {
        return defaultPrinter;
    }

    const nonVirtual = printers.filter((p) => !VIRTUAL_PRINTER_PATTERN.test(p));
    if (nonVirtual.length === 1) {
        return nonVirtual[0];
    }

    return '';
}

export class QzPrintError extends Error {
    code: 'QZ_NOT_RUNNING' | 'NO_PRINTER_SELECTED' | 'PRINT_FAILED';

    constructor(
        code: 'QZ_NOT_RUNNING' | 'NO_PRINTER_SELECTED' | 'PRINT_FAILED',
        message: string,
    ) {
        super(message);
        this.code = code;
    }
}

export async function printRawEscPos(
    escPosPayload: string,
    explicitTarget?: string,
    jobName = 'SamPOS Thermal Slip',
): Promise<string> {
    const connected = await connectQz();
    if (!connected) {
        throw new QzPrintError(
            'QZ_NOT_RUNNING',
            'QZ Tray is not running or could not be reached on this computer.',
        );
    }

    const connType = getSavedConnectionType();

    if (connType === 'serial') {
        const ports = await listQzSerialPorts();
        let targetPort = (explicitTarget ?? getSavedSerialPort()).trim();

        if (targetPort && ports.length > 0 && !ports.includes(targetPort)) {
            const matched = ports.find(
                (p) => p.toLowerCase() === targetPort.toLowerCase(),
            );
            targetPort = matched || '';
        }

        if (!targetPort) {
            throw new QzPrintError(
                'NO_PRINTER_SELECTED',
                'Please select your USB-Serial / COM port first.',
            );
        }

        const baudRate = getSavedBaudRate();
        try {
            await qz.serial.openPort(targetPort, {
                baudRate,
                dataBits: 8,
                stopBits: '1',
                parity: 'NONE',
                flowControl: 'NONE',
            });
            await qz.serial.sendData(targetPort, {
                type: 'PLAIN',
                data: escPosPayload,
            });
            return `${targetPort} (Serial)`;
        } catch (err: unknown) {
            const msg =
                err instanceof Error
                    ? err.message
                    : `Failed to write ESC/POS data to ${targetPort}.`;
            throw new QzPrintError('PRINT_FAILED', msg);
        } finally {
            await qz.serial.closePort(targetPort).catch(() => {});
        }
    }

    const printers = await listQzPrinters();
    let targetPrinter = (explicitTarget ?? getSavedPrinterName()).trim();

    if (targetPrinter && !printers.includes(targetPrinter)) {
        const matched = printers.find(
            (p) => p.toLowerCase() === targetPrinter.toLowerCase(),
        );
        targetPrinter = matched || '';
    }

    if (!targetPrinter) {
        const def = await getDefaultQzPrinter();
        const detected = pickBestThermalPrinter(printers, def);
        if (detected) {
            targetPrinter = detected;
            setSavedPrinterName(detected);
        }
    }

    if (!targetPrinter) {
        throw new QzPrintError(
            'NO_PRINTER_SELECTED',
            'Please select your USB or Bluetooth 58mm thermal printer first.',
        );
    }

    try {
        const config = qz.configs.create(targetPrinter, {
            jobName,
            altPrinting: false,
        });

        await qz.print(config, [
            {
                type: 'raw',
                format: 'command',
                flavor: 'plain',
                data: escPosPayload,
            },
        ]);

        return targetPrinter;
    } catch (err: unknown) {
        const msg =
            err instanceof Error
                ? err.message
                : 'Failed to send raw ESC/POS data via QZ Tray.';
        throw new QzPrintError('PRINT_FAILED', msg);
    }
}

export async function kickCashDrawer(
    explicitTarget?: string,
    pin?: CashDrawerPin,
): Promise<string> {
    const command = buildCashDrawerKickEscPos(pin ?? getSavedDrawerPin());
    return printRawEscPos(command, explicitTarget, 'SamPOS Cash Drawer Kick');
}
