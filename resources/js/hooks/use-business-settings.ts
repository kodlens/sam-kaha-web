import { usePage } from '@inertiajs/react';

export interface BusinessSettingsData {
    business_name: string;
    business_tagline: string;
    business_address: string;
    fda_lto_number: string;
    tin_number: string;
    receipt_title: string;
    receipt_footer_note: string;
    show_bir_tax_breakdown: boolean;
}

export const DEFAULT_BUSINESS_NAME = 'SamPOS';
export const DEFAULT_BUSINESS_TAGLINE = 'Pharmacy & Convenience POS';
export const DEFAULT_BUSINESS_ADDRESS = 'Maranding Lala';
export const DEFAULT_RECEIPT_TITLE = 'Sales Order';
export const DEFAULT_RECEIPT_FOOTER_NOTE = 'This serves as your Sales Order.';
export const APPLICATION_FOOTER_NAME = 'SamPOS';

export function useBusinessSettings() {
    const { business } = usePage<{ business?: Partial<BusinessSettingsData> }>()
        .props;

    const businessName =
        business?.business_name && business.business_name.trim() !== ''
            ? business.business_name.trim()
            : DEFAULT_BUSINESS_NAME;

    const businessTagline =
        typeof business?.business_tagline === 'string'
            ? business.business_tagline.trim()
            : DEFAULT_BUSINESS_TAGLINE;

    const businessAddress =
        typeof business?.business_address === 'string'
            ? business.business_address.trim()
            : DEFAULT_BUSINESS_ADDRESS;

    const fdaLtoNumber =
        typeof business?.fda_lto_number === 'string'
            ? business.fda_lto_number.trim()
            : '';

    const tinNumber =
        typeof business?.tin_number === 'string'
            ? business.tin_number.trim()
            : '';

    const receiptTitle =
        business?.receipt_title && business.receipt_title.trim() !== ''
            ? business.receipt_title.trim()
            : DEFAULT_RECEIPT_TITLE;

    const receiptFooterNote =
        typeof business?.receipt_footer_note === 'string'
            ? business.receipt_footer_note.trim()
            : DEFAULT_RECEIPT_FOOTER_NOTE;

    const showBirTaxBreakdown = Boolean(business?.show_bir_tax_breakdown);

    return {
        businessName,
        businessTagline,
        businessAddress,
        fdaLtoNumber,
        tinNumber,
        receiptTitle,
        receiptFooterNote,
        showBirTaxBreakdown,
    };
}
