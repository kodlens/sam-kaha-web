import qz from 'qz-tray';

export type PrintMode = 'qz' | 'browser';

const STORAGE_PRINTER_KEY = 'sampos.qz_printer_name';
const STORAGE_MODE_KEY = 'sampos.print_mode';

const VIRTUAL_PRINTER_PATTERN =
    /microsoft print to pdf|xps document writer|onenote|fax|send to/i;
const THERMAL_PRINTER_HINT =
    /58|pos|thermal|receipt|xp-|pt-|mpt|goojprt|xprinter|bluetooth|bt|rp58|zj-58/i;

let securityConfigured = false;
let connectingPromise: Promise<boolean> | null = null;

function getCsrfToken(): string {
    if (typeof document === 'undefined') return '';
    const meta = document.querySelector('meta[name="csrf-token"]');
    return meta?.getAttribute('content') || '';
}

function ensureQzSecurity(): void {
    if (securityConfigured || typeof window === 'undefined') return;
    securityConfigured = true;

    qz.security.setCertificatePromise((resolve) => {
        fetch('/qz/certificate', {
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
        fetch('/qz/sign', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'text/plain',
                'X-CSRF-TOKEN': getCsrfToken(),
                'X-Requested-With': 'XMLHttpRequest',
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
    window.dispatchEvent(new CustomEvent('sampos:qz-settings-changed'));
}

export function getSavedPrintMode(): PrintMode {
    if (typeof window === 'undefined') return 'qz';
    const raw = window.localStorage.getItem(STORAGE_MODE_KEY);
    return raw === 'browser' ? 'browser' : 'qz';
}

export function setSavedPrintMode(mode: PrintMode): void {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_MODE_KEY, mode);
    window.dispatchEvent(new CustomEvent('sampos:qz-settings-changed'));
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
    explicitPrinter?: string,
    jobName = 'SamPOS Thermal Slip',
): Promise<string> {
    const connected = await connectQz();
    if (!connected) {
        throw new QzPrintError(
            'QZ_NOT_RUNNING',
            'QZ Tray is not running or could not be reached on this computer.',
        );
    }

    const printers = await listQzPrinters();
    let targetPrinter = (explicitPrinter ?? getSavedPrinterName()).trim();

    if (targetPrinter && !printers.includes(targetPrinter)) {
        // Case-insensitive match fallback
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
            'Please select your 58mm thermal printer first.',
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
