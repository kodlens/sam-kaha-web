import React from 'react';
import { Head, useForm } from '@inertiajs/react';
import { message, Switch } from 'antd';
import {
    Building2,
    Check,
    Eye,
    ReceiptText,
    RotateCcw,
    Sparkles,
} from 'lucide-react';
import AdminLayout from '@/layouts/admin-layout';
import PharmaLogo from '@/components/pharma-logo';
import {
    APPLICATION_FOOTER_NAME,
    DEFAULT_BUSINESS_ADDRESS,
    DEFAULT_BUSINESS_NAME,
    DEFAULT_BUSINESS_TAGLINE,
    DEFAULT_RECEIPT_FOOTER_NOTE,
    DEFAULT_RECEIPT_TITLE,
    type BusinessSettingsData,
} from '@/hooks/use-business-settings';

interface BusinessSettingsProps {
    settings: Partial<BusinessSettingsData>;
}

const RECEIPT_TITLE_PRESETS = [
    'Sales Order',
    'Order Slip',
    'Official Sales Receipt',
];

export default function AdminBusinessSettings({
    settings,
}: BusinessSettingsProps) {
    const { data, setData, put, processing, errors, isDirty } = useForm({
        business_name: settings.business_name || DEFAULT_BUSINESS_NAME,
        business_tagline: settings.business_tagline ?? DEFAULT_BUSINESS_TAGLINE,
        business_address: settings.business_address ?? DEFAULT_BUSINESS_ADDRESS,
        fda_lto_number: settings.fda_lto_number ?? '',
        tin_number: settings.tin_number ?? '',
        receipt_title: settings.receipt_title || DEFAULT_RECEIPT_TITLE,
        receipt_footer_note:
            settings.receipt_footer_note ?? DEFAULT_RECEIPT_FOOTER_NOTE,
        show_bir_tax_breakdown: Boolean(settings.show_bir_tax_breakdown),
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        put('/admin/settings', {
            preserveScroll: true,
            onSuccess: () => {
                message.success(
                    'Business & receipt settings updated across the system.',
                );
            },
            onError: () => {
                message.error('Please review the highlighted fields.');
            },
        });
    };

    const handleResetDefaults = () => {
        setData({
            business_name: DEFAULT_BUSINESS_NAME,
            business_tagline: DEFAULT_BUSINESS_TAGLINE,
            business_address: DEFAULT_BUSINESS_ADDRESS,
            fda_lto_number: '',
            tin_number: '',
            receipt_title: DEFAULT_RECEIPT_TITLE,
            receipt_footer_note: DEFAULT_RECEIPT_FOOTER_NOTE,
            show_bir_tax_breakdown: false,
        });
    };

    const previewName = data.business_name.trim() || DEFAULT_BUSINESS_NAME;
    const previewTagline = data.business_tagline.trim();
    const previewAddress = data.business_address.trim();
    const previewFdaLto = data.fda_lto_number.trim();
    const previewTin = data.tin_number.trim();
    const previewReceiptTitle =
        data.receipt_title.trim() || DEFAULT_RECEIPT_TITLE;
    const previewFooterNote = data.receipt_footer_note.trim();

    return (
        <AdminLayout
            breadcrumbs={[
                { title: 'Business Settings', href: '/admin/settings' },
            ]}
        >
            <Head title="Business Settings" />

            <div className="max-w-5xl space-y-6">
                {/* Page Header */}
                <div>
                    <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <Sparkles className="h-3 w-3" />
                        System Identity & Thermal Slip
                    </div>
                    <h1 className="m-0 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                        Business & Receipt Settings
                    </h1>
                    <p className="m-0 mt-1 text-xs text-slate-500 sm:text-sm">
                        Configure your store name, address, optional regulatory
                        IDs (FDA LTO / TIN), and thermal slip header (e.g. Sales
                        Order) across the Cashier POS and printable reports.
                    </p>
                </div>

                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                    {/* Left: Settings Form */}
                    <form
                        onSubmit={handleSubmit}
                        className="space-y-6 rounded-2xl border border-slate-200/90 bg-white p-6 lg:col-span-7"
                    >
                        {/* Section 1: Store Identity */}
                        <div className="space-y-4">
                            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
                                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                                    <Building2 className="h-4 w-4" />
                                </div>
                                <div>
                                    <h2 className="m-0 text-sm font-bold text-slate-900">
                                        Store / Business Identity
                                    </h2>
                                    <p className="m-0 text-xs text-slate-500">
                                        Default business name is{' '}
                                        <strong>{DEFAULT_BUSINESS_NAME}</strong>
                                        .
                                    </p>
                                </div>
                            </div>

                            <div>
                                <label
                                    htmlFor="business_name"
                                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                                >
                                    Business Name{' '}
                                    <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    id="business_name"
                                    type="text"
                                    required
                                    maxLength={120}
                                    value={data.business_name}
                                    onChange={(e) =>
                                        setData('business_name', e.target.value)
                                    }
                                    placeholder="e.g. SamPOS or Grace Pharmacy & Mart"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-all placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                                />
                                {errors.business_name && (
                                    <p className="m-0 mt-1 text-xs font-medium text-rose-600">
                                        {errors.business_name}
                                    </p>
                                )}
                                <p className="m-0 mt-1.5 text-[11px] text-slate-400">
                                    Appears in the top-left logo, browser page
                                    titles, 58mm sales & X/Z slips, and A4 PDF
                                    report headers.
                                </p>
                            </div>

                            <div>
                                <label
                                    htmlFor="business_tagline"
                                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                                >
                                    Tagline / Business Subtitle{' '}
                                    <span className="font-normal text-slate-400">
                                        (Optional)
                                    </span>
                                </label>
                                <input
                                    id="business_tagline"
                                    type="text"
                                    maxLength={160}
                                    value={data.business_tagline}
                                    onChange={(e) =>
                                        setData(
                                            'business_tagline',
                                            e.target.value,
                                        )
                                    }
                                    placeholder="e.g. Pharmacy & Convenience POS"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-all placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                                />
                                {errors.business_tagline && (
                                    <p className="m-0 mt-1 text-xs font-medium text-rose-600">
                                        {errors.business_tagline}
                                    </p>
                                )}
                            </div>

                            <div>
                                <label
                                    htmlFor="business_address"
                                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                                >
                                    Store Address / Location{' '}
                                    <span className="font-normal text-slate-400">
                                        (Optional)
                                    </span>
                                </label>
                                <input
                                    id="business_address"
                                    type="text"
                                    maxLength={255}
                                    value={data.business_address}
                                    onChange={(e) =>
                                        setData(
                                            'business_address',
                                            e.target.value,
                                        )
                                    }
                                    placeholder="e.g. Maranding Lala"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-all placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                                />
                                {errors.business_address && (
                                    <p className="m-0 mt-1 text-xs font-medium text-rose-600">
                                        {errors.business_address}
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* Section 2: Thermal Slip & Regulatory Fields */}
                        <div className="space-y-4 border-t border-slate-100 pt-5">
                            <div className="flex items-center gap-2.5 pb-1">
                                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                                    <ReceiptText className="h-4 w-4" />
                                </div>
                                <div>
                                    <h2 className="m-0 text-sm font-bold text-slate-900">
                                        58mm Thermal Slip & Regulatory Details
                                    </h2>
                                    <p className="m-0 text-xs text-slate-500">
                                        Use <strong>Sales Order</strong> when
                                        non-BIR registered; blank FDA LTO / TIN
                                        fields are hidden automatically on
                                        slips.
                                    </p>
                                </div>
                            </div>

                            <div>
                                <label
                                    htmlFor="receipt_title"
                                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                                >
                                    Receipt / Slip Header Title
                                </label>
                                <input
                                    id="receipt_title"
                                    type="text"
                                    maxLength={80}
                                    value={data.receipt_title}
                                    onChange={(e) =>
                                        setData('receipt_title', e.target.value)
                                    }
                                    placeholder="e.g. Sales Order"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-all placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                                />
                                {errors.receipt_title && (
                                    <p className="m-0 mt-1 text-xs font-medium text-rose-600">
                                        {errors.receipt_title}
                                    </p>
                                )}
                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                    <span className="text-[11px] text-slate-400">
                                        Quick presets:
                                    </span>
                                    {RECEIPT_TITLE_PRESETS.map((preset) => {
                                        const active =
                                            data.receipt_title
                                                .trim()
                                                .toLowerCase() ===
                                            preset.toLowerCase();
                                        return (
                                            <button
                                                key={preset}
                                                type="button"
                                                onClick={() =>
                                                    setData(
                                                        'receipt_title',
                                                        preset,
                                                    )
                                                }
                                                className={`cursor-pointer rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                                                    active
                                                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                                                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                                }`}
                                            >
                                                {preset}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label
                                        htmlFor="fda_lto_number"
                                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                                    >
                                        FDA LTO No.{' '}
                                        <span className="font-normal text-slate-400">
                                            (Optional)
                                        </span>
                                    </label>
                                    <input
                                        id="fda_lto_number"
                                        type="text"
                                        maxLength={100}
                                        value={data.fda_lto_number}
                                        onChange={(e) =>
                                            setData(
                                                'fda_lto_number',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Leave blank to hide"
                                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-all placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                                    />
                                    {errors.fda_lto_number && (
                                        <p className="m-0 mt-1 text-xs font-medium text-rose-600">
                                            {errors.fda_lto_number}
                                        </p>
                                    )}
                                </div>

                                <div>
                                    <label
                                        htmlFor="tin_number"
                                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                                    >
                                        TIN{' '}
                                        <span className="font-normal text-slate-400">
                                            (Optional)
                                        </span>
                                    </label>
                                    <input
                                        id="tin_number"
                                        type="text"
                                        maxLength={100}
                                        value={data.tin_number}
                                        onChange={(e) =>
                                            setData(
                                                'tin_number',
                                                e.target.value,
                                            )
                                        }
                                        placeholder="Leave blank to hide"
                                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-all placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                                    />
                                    {errors.tin_number && (
                                        <p className="m-0 mt-1 text-xs font-medium text-rose-600">
                                            {errors.tin_number}
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div>
                                <label
                                    htmlFor="receipt_footer_note"
                                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                                >
                                    Receipt Footer Note{' '}
                                    <span className="font-normal text-slate-400">
                                        (Optional)
                                    </span>
                                </label>
                                <input
                                    id="receipt_footer_note"
                                    type="text"
                                    maxLength={255}
                                    value={data.receipt_footer_note}
                                    onChange={(e) =>
                                        setData(
                                            'receipt_footer_note',
                                            e.target.value,
                                        )
                                    }
                                    placeholder="e.g. This serves as your Sales Order."
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-all placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 focus:outline-none"
                                />
                                {errors.receipt_footer_note && (
                                    <p className="m-0 mt-1 text-xs font-medium text-rose-600">
                                        {errors.receipt_footer_note}
                                    </p>
                                )}
                            </div>

                            <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3">
                                <div>
                                    <p className="m-0 text-xs font-semibold text-slate-800">
                                        Show BIR Tax Summary on POS Slip
                                    </p>
                                    <p className="m-0 mt-0.5 text-[11px] text-slate-500">
                                        Keep turned off for non-BIR Sales Order
                                        slips; enable when printing VAT
                                        breakdowns.
                                    </p>
                                </div>
                                <Switch
                                    checked={data.show_bir_tax_breakdown}
                                    onChange={(checked) =>
                                        setData(
                                            'show_bir_tax_breakdown',
                                            checked,
                                        )
                                    }
                                />
                            </div>
                        </div>

                        {/* Application Credit Notice */}
                        <div className="rounded-xl border border-slate-200/70 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
                            Software footer credit remains{' '}
                            <strong className="text-slate-700">
                                {APPLICATION_FOOTER_NAME}
                            </strong>{' '}
                            across system footers and thermal slip software
                            stamps.
                        </div>

                        {/* Form Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2">
                            <button
                                type="button"
                                onClick={handleResetDefaults}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
                            >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Reset to Defaults
                            </button>

                            <button
                                type="submit"
                                disabled={processing}
                                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-500 disabled:opacity-60"
                            >
                                <Check className="h-4 w-4" />
                                {processing
                                    ? 'Saving...'
                                    : isDirty
                                      ? 'Save Changes'
                                      : 'Save Settings'}
                            </button>
                        </div>
                    </form>

                    {/* Right: Live Branding Preview */}
                    <div className="space-y-4 lg:col-span-5">
                        <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5">
                            <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                <Eye className="h-3.5 w-3.5 text-emerald-600" />
                                Live Branding & Slip Preview
                            </div>

                            {/* 1. Sidebar / Header Logo Preview */}
                            <div className="space-y-1.5">
                                <span className="text-[11px] font-medium text-slate-400">
                                    Sidebar & POS Header
                                </span>
                                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5">
                                    <PharmaLogo
                                        variant="dark"
                                        overrideName={previewName}
                                        overrideTagline={previewTagline}
                                    />
                                </div>
                            </div>

                            {/* 2. Browser Tab Title Preview */}
                            <div className="space-y-1.5">
                                <span className="text-[11px] font-medium text-slate-400">
                                    Browser Tab Title
                                </span>
                                <div className="truncate rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
                                    Cashier POS Terminal —{' '}
                                    <strong className="text-slate-900">
                                        {previewName}
                                    </strong>
                                </div>
                            </div>

                            {/* 3. 58mm Thermal Slip Preview */}
                            <div className="space-y-1.5">
                                <span className="text-[11px] font-medium text-slate-400">
                                    58mm Thermal Slip Header & Footer
                                </span>
                                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center font-mono">
                                    <p className="m-0 text-xs font-bold break-words text-slate-900 uppercase">
                                        {previewName}
                                    </p>
                                    {previewTagline && (
                                        <p className="m-0 mt-0.5 text-[10px] break-words text-slate-600">
                                            {previewTagline}
                                        </p>
                                    )}
                                    {previewFdaLto && (
                                        <p className="m-0 text-[9.5px] break-words text-slate-500">
                                            FDA LTO No: {previewFdaLto}
                                        </p>
                                    )}
                                    {previewTin && (
                                        <p className="m-0 text-[9.5px] break-words text-slate-500">
                                            TIN: {previewTin}
                                        </p>
                                    )}
                                    {previewAddress && (
                                        <p className="m-0 text-[9.5px] break-words text-slate-500">
                                            {previewAddress}
                                        </p>
                                    )}
                                    <p className="m-0 mt-1.5 text-[10.5px] font-bold break-words text-slate-900 uppercase">
                                        {previewReceiptTitle}
                                    </p>
                                    <div className="my-2.5 border-t border-dashed border-slate-200" />
                                    {data.show_bir_tax_breakdown && (
                                        <p className="m-0 mb-1 text-[9px] font-semibold text-emerald-700 uppercase">
                                            [BIR Tax Summary Enabled]
                                        </p>
                                    )}
                                    {previewFooterNote && (
                                        <p className="m-0 text-[9.5px] break-words text-slate-600">
                                            {previewFooterNote}
                                        </p>
                                    )}
                                    <p className="m-0 mt-0.5 text-[8.5px] text-slate-400">
                                        POS Software: {APPLICATION_FOOTER_NAME}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </AdminLayout>
    );
}
