import { usePage } from '@inertiajs/react';

export interface BusinessSettingsData {
    business_name: string;
    business_tagline: string;
}

export const DEFAULT_BUSINESS_NAME = 'SamPOS';
export const DEFAULT_BUSINESS_TAGLINE = 'Pharmacy & Convenience POS';
export const APPLICATION_FOOTER_NAME = 'SamPOS';

export function useBusinessSettings() {
    const { business } = usePage<{ business?: Partial<BusinessSettingsData> }>().props;

    const businessName =
        business?.business_name && business.business_name.trim() !== ''
            ? business.business_name.trim()
            : DEFAULT_BUSINESS_NAME;

    const businessTagline =
        typeof business?.business_tagline === 'string'
            ? business.business_tagline.trim()
            : DEFAULT_BUSINESS_TAGLINE;

    return {
        businessName,
        businessTagline,
    };
}
