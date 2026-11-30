import React from 'react';
import { Head, useForm } from '@inertiajs/react';
import { message } from 'antd';
import { Building2, Check, Eye, RotateCcw, Sparkles } from 'lucide-react';
import AdminLayout from '@/layouts/admin-layout';
import PharmaLogo from '@/components/pharma-logo';
import {
    APPLICATION_FOOTER_NAME,
    DEFAULT_BUSINESS_NAME,
    DEFAULT_BUSINESS_TAGLINE,
} from '@/hooks/use-business-settings';

interface BusinessSettingsProps {
    settings: {
        business_name: string;
        business_tagline: string;
    };
}

export default function AdminBusinessSettings({ settings }: BusinessSettingsProps) {
    const { data, setData, put, processing, errors, isDirty } = useForm({
        business_name: settings.business_name || DEFAULT_BUSINESS_NAME,
        business_tagline: settings.business_tagline ?? DEFAULT_BUSINESS_TAGLINE,
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        put('/admin/settings', {
            preserveScroll: true,
            onSuccess: () => {
                message.success('Business branding updated across the system.');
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
        });
    };

    const previewName = data.business_name.trim() || DEFAULT_BUSINESS_NAME;
    const previewTagline = data.business_tagline.trim();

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
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 mb-2">
                        <Sparkles className="h-3 w-3" />
                        System Identity
                    </div>
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 m-0">
                        Business & Website Settings
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-500 mt-1 m-0">
                        Configure the business name and subtitle shown across the Admin sidebar, Cashier POS terminal, browser tab titles, thermal receipts, and A4 PDF reports.
                    </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Left: Settings Form */}
                    <form
                        onSubmit={handleSubmit}
                        className="lg:col-span-7 rounded-2xl border border-slate-200/90 bg-white p-6 space-y-5"
                    >
                        <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                                <Building2 className="h-4 w-4" />
                            </div>
                            <div>
                                <h2 className="text-sm font-bold text-slate-900 m-0">
                                    Store / Business Identity
                                </h2>
                                <p className="text-xs text-slate-500 m-0">
                                    Default business name is <strong>{DEFAULT_BUSINESS_NAME}</strong>.
                                </p>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label
                                    htmlFor="business_name"
                                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                                >
                                    Business Name <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    id="business_name"
                                    type="text"
                                    required
                                    maxLength={120}
                                    value={data.business_name}
                                    onChange={(e) => setData('business_name', e.target.value)}
                                    placeholder="e.g. SamPOS or Grace Pharmacy & Mart"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15 transition-all"
                                />
                                {errors.business_name && (
                                    <p className="mt-1 text-xs font-medium text-rose-600 m-0">
                                        {errors.business_name}
                                    </p>
                                )}
                                <p className="mt-1.5 text-[11px] text-slate-400 m-0">
                                    Appears in the top-left logo, browser page titles, 80mm sales & X/Z slips, and A4 PDF report headers.
                                </p>
                            </div>

                            <div>
                                <label
                                    htmlFor="business_tagline"
                                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                                >
                                    Tagline / Business Subtitle{' '}
                                    <span className="font-normal text-slate-400">(Optional)</span>
                                </label>
                                <input
                                    id="business_tagline"
                                    type="text"
                                    maxLength={160}
                                    value={data.business_tagline}
                                    onChange={(e) => setData('business_tagline', e.target.value)}
                                    placeholder="e.g. Pharmacy & Convenience POS"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15 transition-all"
                                />
                                {errors.business_tagline && (
                                    <p className="mt-1 text-xs font-medium text-rose-600 m-0">
                                        {errors.business_tagline}
                                    </p>
                                )}
                                <p className="mt-1.5 text-[11px] text-slate-400 m-0">
                                    Shown beneath the business name in the logo and printable report headers.
                                </p>
                            </div>
                        </div>

                        {/* Application Credit Notice */}
                        <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5 text-xs text-slate-500">
                            Software footer credit remains <strong className="text-slate-700">{APPLICATION_FOOTER_NAME}</strong> across system footers and official receipt software stamps.
                        </div>

                        {/* Form Actions */}
                        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                            <button
                                type="button"
                                onClick={handleResetDefaults}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
                            >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Reset to {DEFAULT_BUSINESS_NAME}
                            </button>

                            <button
                                type="submit"
                                disabled={processing}
                                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 transition-colors shadow-xs cursor-pointer"
                            >
                                <Check className="h-4 w-4" />
                                {processing ? 'Saving...' : isDirty ? 'Save Changes' : 'Save Settings'}
                            </button>
                        </div>
                    </form>

                    {/* Right: Live Branding Preview */}
                    <div className="lg:col-span-5 space-y-4">
                        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4">
                            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                                <Eye className="h-3.5 w-3.5 text-emerald-600" />
                                Live Branding Preview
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
                                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 truncate">
                                    Cashier POS Terminal — <strong className="text-slate-900">{previewName}</strong>
                                </div>
                            </div>

                            {/* 3. Receipt & PDF Header Preview */}
                            <div className="space-y-1.5">
                                <span className="text-[11px] font-medium text-slate-400">
                                    80mm Receipt & PDF Letterhead
                                </span>
                                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center font-mono">
                                    <p className="text-xs font-bold uppercase text-slate-900 m-0">
                                        {previewName}
                                    </p>
                                    {previewTagline && (
                                        <p className="text-[10px] text-slate-500 m-0 mt-0.5">
                                            {previewTagline}
                                        </p>
                                    )}
                                    <div className="my-2.5 border-t border-dashed border-slate-200" />
                                    <p className="text-[9px] text-slate-400 m-0">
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
