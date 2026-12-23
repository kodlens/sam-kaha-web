import { APPLICATION_FOOTER_NAME } from '@/hooks/use-business-settings';
import type { CashierShift, Transaction } from '@/types/pharmacy';

export type CashDrawerPin = 2 | 5;

export interface EscPosBusinessInfo {
    businessName: string;
    businessTagline: string;
    businessAddress: string;
    fdaLtoNumber: string;
    tinNumber: string;
    receiptTitle: string;
    receiptFooterNote: string;
    showBirTaxBreakdown: boolean;
}

const LINE_WIDTH = 32; // Standard 58mm thermal printer Font A (12x24 dots on 384-dot printhead)

const ESC = '\x1B';
const INIT = `${ESC}@`;
const ALIGN_LEFT = `${ESC}a\x00`;
const ALIGN_CENTER = `${ESC}a\x01`;
const BOLD_ON = `${ESC}E\x01`;
const BOLD_OFF = `${ESC}E\x00`;

const DASH_DIVIDER = `${'-'.repeat(LINE_WIDTH)}\n`;

/**
 * Normalizes UTF-8 text into clean single-byte printable ASCII for 58mm ESC/POS printers.
 */
function toAscii(input: string | number | null | undefined): string {
    if (input === null || input === undefined) return '';
    return String(input)
        .replace(/₱/g, 'P')
        .replace(/[•·]/g, '-')
        .replace(/[—–]/g, '-')
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'")
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\x20-\x7E]/g, '');
}

function peso(amount: number): string {
    return `P${amount.toFixed(2)}`;
}

function pesoFormatted(amount: number): string {
    return `P${amount.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

function wrapLine(text: string, width = LINE_WIDTH): string[] {
    const clean = toAscii(text).trim();
    if (!clean) return [];
    if (clean.length <= width) return [clean];

    const words = clean.split(/\s+/);
    const lines: string[] = [];
    let current = '';

    for (const word of words) {
        if (word.length > width) {
            if (current) {
                lines.push(current);
                current = '';
            }
            for (let i = 0; i < word.length; i += width) {
                lines.push(word.slice(i, i + width));
            }
            continue;
        }

        const candidate = current ? `${current} ${word}` : word;
        if (candidate.length <= width) {
            current = candidate;
        } else {
            if (current) lines.push(current);
            current = word;
        }
    }

    if (current) lines.push(current);
    return lines;
}

function centerLines(text: string, bold = false): string {
    const lines = wrapLine(text, LINE_WIDTH);
    if (lines.length === 0) return '';
    const body = lines.map((l) => `${l}\n`).join('');
    return `${ALIGN_CENTER}${bold ? BOLD_ON : ''}${body}${bold ? BOLD_OFF : ''}${ALIGN_LEFT}`;
}

function formatRow(
    left: string,
    right: string,
    options?: { bold?: boolean; boldRight?: boolean },
): string {
    const l = toAscii(left).trim();
    const r = toAscii(right).trim();
    const bold = options?.bold ?? false;
    const boldRight = options?.boldRight ?? false;

    if (l.length + 1 + r.length <= LINE_WIDTH) {
        const spaces = ' '.repeat(LINE_WIDTH - l.length - r.length);
        if (bold) {
            return `${BOLD_ON}${l}${spaces}${r}${BOLD_OFF}\n`;
        }
        if (boldRight) {
            return `${l}${spaces}${BOLD_ON}${r}${BOLD_OFF}\n`;
        }
        return `${l}${spaces}${r}\n`;
    }

    // Wrap left side and put right value on the last line if it fits, else right-aligned below
    const wrappedLeft = wrapLine(l, LINE_WIDTH);
    let out = '';

    for (let i = 0; i < wrappedLeft.length - 1; i++) {
        out += `${bold ? BOLD_ON : ''}${wrappedLeft[i]}${bold ? BOLD_OFF : ''}\n`;
    }

    const lastLeft = wrappedLeft[wrappedLeft.length - 1] || '';
    if (lastLeft.length + 1 + r.length <= LINE_WIDTH) {
        const spaces = ' '.repeat(LINE_WIDTH - lastLeft.length - r.length);
        if (bold) {
            out += `${BOLD_ON}${lastLeft}${spaces}${r}${BOLD_OFF}\n`;
        } else if (boldRight) {
            out += `${lastLeft}${spaces}${BOLD_ON}${r}${BOLD_OFF}\n`;
        } else {
            out += `${lastLeft}${spaces}${r}\n`;
        }
    } else {
        out += `${bold ? BOLD_ON : ''}${lastLeft}${bold ? BOLD_OFF : ''}\n`;
        const padLeft = ' '.repeat(Math.max(0, LINE_WIDTH - r.length));
        out += `${padLeft}${bold || boldRight ? BOLD_ON : ''}${r}${bold || boldRight ? BOLD_OFF : ''}\n`;
    }

    return out;
}

/**
 * Builds the standard ESC/POS cash drawer kick pulse (`ESC p m t1 t2`)
 * for an RJ11/RJ12 cash drawer plugged into the printer's DK port.
 *
 * - Pin 2 (`m = 0`): standard for ~95% of drawers (Xprinter, Epson, Posiflex, etc.)
 * - Pin 5 (`m = 1`): secondary/Pin-5 wired drawers
 */
export function buildCashDrawerKickEscPos(pin: CashDrawerPin = 2): string {
    const pinByte = pin === 5 ? '\x01' : '\x00';
    return `${ESC}p${pinByte}\x19\xFA`;
}

/**
 * Builds a complete 58mm (32-column) raw ESC/POS payload for a POS Sales Order / Receipt.
 */
export function buildSalesOrderEscPos(
    transaction: Transaction,
    settings: EscPosBusinessInfo,
    options?: {
        kickDrawer?: boolean;
        drawerPin?: CashDrawerPin;
        hideDiscounts?: boolean;
    },
): string {
    const showDiscounts = !options?.hideDiscounts;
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
    const returnCredit = Number(transaction.return_credit_amount || 0);
    const hasDeductions = vatReliefAmount > 0 || discountAmount > 0;

    const formattedDate = new Date(
        transaction.created_at || new Date(),
    ).toLocaleString('en-US', {
        dateStyle: 'short',
        timeStyle: 'short',
    });

    let out = INIT;

    // 1. Store Header
    out += centerLines(settings.businessName.toUpperCase(), true);
    if (settings.businessTagline) {
        out += centerLines(settings.businessTagline);
    }
    if (settings.fdaLtoNumber) {
        out += centerLines(`FDA LTO No: ${settings.fdaLtoNumber}`);
    }
    if (settings.tinNumber) {
        out += centerLines(`TIN: ${settings.tinNumber}`);
    }
    if (settings.businessAddress) {
        out += centerLines(settings.businessAddress);
    }
    out += centerLines(settings.receiptTitle.toUpperCase(), true);
    out += DASH_DIVIDER;

    // 2. Metadata
    out += formatRow(
        settings.showBirTaxBreakdown ? 'Invoice:' : 'Order No:',
        transaction.invoice_number,
        { boldRight: true },
    );
    out += formatRow('Date:', formattedDate);
    out += formatRow('Cashier:', transaction.cashier?.name || 'Cashier');
    out += formatRow(
        'Payment:',
        (transaction.payment_method || 'cash').toUpperCase(),
        { boldRight: true },
    );
    if (transaction.payment_reference) {
        out += formatRow('Ref:', transaction.payment_reference);
    }
    out += DASH_DIVIDER;

    // 3. Optional SC / PWD Customer Details
    if (transaction.customer_name) {
        out += `${BOLD_ON}SC / PWD DETAILS${BOLD_OFF}\n`;
        out += formatRow('Name:', transaction.customer_name);
        out += formatRow('ID No:', transaction.customer_id_number || 'N/A');
        if (transaction.customer_booklet_number) {
            out += formatRow('Booklet:', transaction.customer_booklet_number);
        }
        out += DASH_DIVIDER;
    }

    // 4. Purchased Items
    out += formatRow('ITEM / QTY', 'AMOUNT', { bold: true });
    out += DASH_DIVIDER;

    for (const item of transaction.items || []) {
        const baseName = item.product?.generic_name
            ? `${item.product.generic_name} (${item.product.brand_name})`
            : item.product?.brand_name || 'Item';
        const fullItemTitle = item.product?.dosage_strength
            ? `${baseName} ${item.product.dosage_strength}`
            : baseName;

        for (const line of wrapLine(fullItemTitle)) {
            out += `${BOLD_ON}${line}${BOLD_OFF}\n`;
        }

        const lineGross = Number(item.subtotal ?? item.total_amount ?? 0);
        const lineDisc = Number(item.discount_amount || 0);
        const isLineVatExempt =
            orderDiscountTotal > 0 &&
            vatReliefAmount > 0 &&
            item.sc_pwd_discountable &&
            lineDisc === 0;

        const uomLabel =
            item.unit_of_measure?.short_code ||
            item.unit_of_measure?.name ||
            '';
        const taxTag = settings.showBirTaxBreakdown
            ? ` (${item.is_vatable ? (isLineVatExempt ? 'VAT-Ex' : 'VAT') : 'Non-VAT'})`
            : '';
        const qtyLine = `${item.quantity} ${uomLabel} @ ${peso(Number(item.unit_price))}${taxTag}`;

        out += formatRow(qtyLine, peso(lineGross), {
            boldRight: true,
        });

        if (showDiscounts && lineDisc > 0) {
            out += formatRow('  Less Item Disc:', `-${peso(lineDisc)}`);
        }
    }

    out += DASH_DIVIDER;

    // 5. Totals
    if (showDiscounts && hasDeductions) {
        out += formatRow('Gross Subtotal:', peso(subtotal));
    }
    if (showDiscounts && itemDiscountTotal > 0) {
        out += formatRow('Less Item Disc:', `-${peso(itemDiscountTotal)}`);
    }
    if (vatReliefAmount > 0) {
        out += formatRow('Less 12% VAT Ex:', `-${peso(vatReliefAmount)}`);
    }
    if (showDiscounts && orderDiscountTotal > 0) {
        const orderDiscLabel =
            vatReliefAmount > 0 || Boolean(transaction.customer_name)
                ? 'Less SC/PWD Disc:'
                : 'Less Order Disc:';
        out += formatRow(orderDiscLabel, `-${peso(orderDiscountTotal)}`);
    }

    out += formatRow('TOTAL DUE:', peso(totalAmount), { bold: true });
    if (returnCredit > 0) {
        const retNo = transaction.exchange_return?.return_number;
        out += formatRow(retNo ? `Less Return ${retNo}:` : 'Less Return Credit:', `-${peso(returnCredit)}`);
        out += formatRow('AMOUNT DUE:', peso(Math.max(0, totalAmount - returnCredit)), { bold: true });
    }
    out += formatRow('Tendered:', peso(paidAmount));
    out += formatRow('Change Due:', peso(changeAmount), { bold: true });
    out += DASH_DIVIDER;

    // 6. Optional BIR Tax Summary
    if (settings.showBirTaxBreakdown) {
        out += `${BOLD_ON}BIR TAX SUMMARY:${BOLD_OFF}\n`;
        out += formatRow('Vatable Sales:', peso(vatableSales));
        out += formatRow('VAT-Exempt Sales:', peso(vatExemptSales));
        out += formatRow('12% VAT:', peso(vatAmount));
        out += formatRow('12% VAT Relief:', peso(vatReliefAmount));
        out += DASH_DIVIDER;
    }

    // 7. Optional Prescription Details
    if (transaction.prescription) {
        out += `${BOLD_ON}RX PRESCRIPTION DETAILS${BOLD_OFF}\n`;
        out += formatRow(
            'Physician:',
            `Dr. ${transaction.prescription.doctor_name}`,
        );
        out += formatRow(
            'PRC Lic:',
            transaction.prescription.doctor_license_no,
        );
        out += formatRow('Patient:', transaction.prescription.patient_name);
        out += DASH_DIVIDER;
    }

    // 8. Footer + Clean Tear-Bar Feed
    out += centerLines('THANK YOU FOR YOUR PATRONAGE!', true);
    if (settings.receiptFooterNote) {
        out += centerLines(settings.receiptFooterNote);
    }
    out += centerLines(`POS Software: ${APPLICATION_FOOTER_NAME}`);
    out += '\n\n\n';

    if (options?.kickDrawer) {
        out += buildCashDrawerKickEscPos(options.drawerPin ?? 2);
    }

    return out;
}

/**
 * Builds a complete 58mm (32-column) raw ESC/POS payload for X-Reading / Z-Reading slips.
 */
export function buildShiftReadingEscPos(
    shift: CashierShift,
    type: 'X-Reading' | 'Z-Reading',
    settings: Pick<
        EscPosBusinessInfo,
        'businessName' | 'businessTagline' | 'businessAddress' | 'tinNumber'
    >,
): string {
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

    let out = INIT;

    out += centerLines(settings.businessName.toUpperCase(), true);
    if (settings.businessTagline) {
        out += centerLines(settings.businessTagline);
    }
    if (settings.tinNumber) {
        out += centerLines(`TIN: ${settings.tinNumber}`);
    }
    if (settings.businessAddress) {
        out += centerLines(settings.businessAddress);
    }
    out += centerLines(`OFFICIAL ${type.toUpperCase()}`, true);
    out += DASH_DIVIDER;

    out += formatRow('Shift No:', `#${shift.id}`, { boldRight: true });
    out += formatRow('Terminal:', shift.device_terminal_id || 'TERM-01');
    out += formatRow('Cashier:', shift.cashier?.name || 'Cashier');
    out += formatRow('Status:', shift.status.toUpperCase(), {
        boldRight: true,
    });
    out += formatRow(
        'Opened:',
        new Date(shift.opened_at).toLocaleString('en-US', {
            dateStyle: 'short',
            timeStyle: 'short',
        }),
    );
    if (shift.closed_at) {
        out += formatRow(
            'Closed:',
            new Date(shift.closed_at).toLocaleString('en-US', {
                dateStyle: 'short',
                timeStyle: 'short',
            }),
        );
    }
    out += DASH_DIVIDER;

    out += `${BOLD_ON}SALES ACTIVITY${BOLD_OFF}\n`;
    out += formatRow('(+) Cash Sales:', pesoFormatted(cashSales));
    out += formatRow('(+) Non-Cash:', pesoFormatted(nonCashSales));
    out += formatRow('Gross Sales:', pesoFormatted(grossSales), { bold: true });
    out += DASH_DIVIDER;

    out += `${BOLD_ON}DRAWER RECONCILIATION${BOLD_OFF}\n`;
    out += formatRow('(+) Opening Float:', pesoFormatted(openingFloat));
    out += formatRow('(+) Cash Collected:', pesoFormatted(cashSales));
    out += formatRow('(-) Cash Drops:', `-${pesoFormatted(cashDrops)}`);
    out += formatRow('Expected Cash:', pesoFormatted(expectedCash), {
        bold: true,
    });
    if (closingCash !== null) {
        out += formatRow('Counted Cash:', pesoFormatted(closingCash), {
            bold: true,
        });
    }
    if (closingCash !== null && cashDiff !== null) {
        const diffText = cashDiff > 0 ? `+${peso(cashDiff)}` : peso(cashDiff);
        out += formatRow('Variance:', diffText, { bold: true });
    }
    out += DASH_DIVIDER;

    if (
        shift.denomination_breakdown &&
        Object.keys(shift.denomination_breakdown).length > 0
    ) {
        out += `${BOLD_ON}COUNTED DENOMINATIONS${BOLD_OFF}\n`;
        for (const [denom, count] of Object.entries(
            shift.denomination_breakdown,
        )) {
            if (Number(count) <= 0) continue;
            out += formatRow(
                `P${denom}:`,
                `${count} ${denom === 'coins' ? 'PHP' : 'pcs'}`,
            );
        }
        out += DASH_DIVIDER;
    }

    out += '\n\n';
    out += centerLines('------------------------');
    out += centerLines('Cashier Signature');
    out += '\n\n';
    out += centerLines('------------------------');
    out += centerLines('Pharmacist / Supervisor');
    out += DASH_DIVIDER;
    out += centerLines(`System Generated - ${APPLICATION_FOOTER_NAME}`);
    out += '\n\n\n';

    return out;
}

/**
 * Builds a quick 32-column test slip to verify QZ Tray Bluetooth/USB connectivity.
 */
export function buildTestSlipEscPos(
    printerName: string,
    businessName: string,
): string {
    let out = INIT;
    out += centerLines(businessName.toUpperCase(), true);
    out += centerLines('QZ TRAY 58MM ESC/POS TEST', true);
    out += DASH_DIVIDER;
    out += formatRow('Printer:', printerName);
    out += formatRow(
        'Time:',
        new Date().toLocaleString('en-US', {
            dateStyle: 'short',
            timeStyle: 'short',
        }),
    );
    out += DASH_DIVIDER;
    out += '12345678901234567890123456789012\n';
    out += centerLines('32-Column Alignment Verified!');
    out += '\n\n\n';
    return out;
}
