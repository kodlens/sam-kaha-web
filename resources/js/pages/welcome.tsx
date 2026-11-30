import React from 'react';
import { Head, Link, usePage } from '@inertiajs/react';
import {
    ArrowLeftRight,
    ArrowRight,
    CheckCircle2,
    FileSpreadsheet,
    LayoutDashboard,
    PackageCheck,
    Percent,
    ShieldCheck,
    ShoppingCart,
} from 'lucide-react';
import PharmaLogo from '@/components/pharma-logo';
import { APPLICATION_FOOTER_NAME, useBusinessSettings } from '@/hooks/use-business-settings';
import type { User } from '@/types';

export default function Welcome() {
    const { auth } = usePage<{ auth?: { user?: User | null } }>().props;
    const { businessTagline } = useBusinessSettings();
    const user = auth?.user;

    const cashierHref = user
        ? user.role === 'cashier'
            ? '/cashier/pos'
            : '/admin/dashboard'
        : '/login';
    const adminHref = user
        ? user.role === 'admin'
            ? '/admin/dashboard'
            : '/cashier/pos'
        : '/login';
    const primaryHref = user
        ? user.role === 'admin'
            ? '/admin/dashboard'
            : '/cashier/pos'
        : '/login';

    const capabilities = [
        {
            icon: PackageCheck,
            title: 'FEFO Batch Control',
            detail: 'Automatic First-Expired, First-Out lot deduction for medicines.',
        },
        {
            icon: ArrowLeftRight,
            title: 'Dual Stock Ledger',
            detail: 'Separate simple stock-in/out card for groceries & supplies.',
        },
        {
            icon: Percent,
            title: 'BIR & SC/PWD Tax',
            detail: 'Built-in 12% VAT relief and 20% statutory discount computation.',
        },
        {
            icon: FileSpreadsheet,
            title: 'X/Z & A4 PDF Reports',
            detail: 'Thermal shift readings plus printable BIR sales & margin PDFs.',
        },
    ];

    return (
        <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans flex flex-col selection:bg-emerald-100 selection:text-emerald-900">
            <Head title={businessTagline || 'Pharmacy & Retail System'} />

            {/* MINIMALIST HEADER */}
            <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
                    <Link href="/" className="flex items-center no-underline">
                        <PharmaLogo variant="dark" />
                    </Link>

                    <div className="flex items-center gap-3">
                        {user && (
                            <span className="hidden sm:inline-block text-xs font-medium text-slate-500">
                                Signed in as <strong className="text-slate-800">{user.name}</strong>
                            </span>
                        )}
                        <Link
                            href={primaryHref}
                            style={{ color: '#ffffff' }}
                            className="inline-flex h-9 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white no-underline hover:bg-emerald-500 transition-colors shadow-2xs"
                        >
                            <span>{user ? 'Open Workspace' : 'Sign In'}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                    </div>
                </div>
            </header>

            {/* MAIN CONTENT */}
            <main className="relative flex-1 flex flex-col justify-center px-4 sm:px-6 py-12 sm:py-16 overflow-hidden">
                {/* Soft Minimalist Mint Glow */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-[360px] w-[680px] rounded-full bg-emerald-200/35 blur-3xl"
                />

                <div className="relative z-10 max-w-5xl mx-auto w-full space-y-10">
                    {/* HERO COPY */}
                    <div className="text-center max-w-2xl mx-auto space-y-4">
                        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Philippine Pharmacy & Convenience POS</span>
                        </div>

                        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.15] m-0">
                            Clean, Fast Dispensing &{' '}
                            <span className="text-emerald-600">Inventory Control</span>
                        </h1>

                        <p className="text-sm sm:text-base text-slate-500 leading-relaxed m-0">
                            Purpose-built for community pharmacies and convenience stores—combining real-time barcode checkout, FEFO expiry protection, statutory tax compliance, and audit-ready PDF reports.
                        </p>
                    </div>

                    {/* PORTAL ENTRY CARDS */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-4xl mx-auto">
                        {/* Cashier Register Card */}
                        <Link
                            href={cashierHref}
                            className="group rounded-2xl border border-slate-200/90 bg-white p-6 sm:p-7 flex flex-col justify-between no-underline hover:border-emerald-400 hover:shadow-md hover:shadow-emerald-500/5 transition-all"
                        >
                            <div>
                                <div className="flex items-center justify-between mb-5">
                                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                                        <ShoppingCart className="h-5 w-5" />
                                    </div>
                                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                        Front Counter
                                    </span>
                                </div>

                                <h2 className="text-lg font-bold text-slate-900 m-0">
                                    Cashier POS Terminal
                                </h2>
                                <p className="text-xs sm:text-sm text-slate-500 mt-1.5 mb-4 leading-relaxed">
                                    High-visibility register for fast barcode scanning, multi-unit dispensing, parked carts, and cash drawer shift management.
                                </p>

                                <ul className="space-y-1.5 m-0 p-0 list-none text-xs text-slate-600">
                                    <li className="flex items-center gap-2">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                                        <span>Real-time stock lookup & multi-UOM pricing</span>
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                                        <span>Senior Citizen & PWD VAT-exempt checkout</span>
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                                        <span>80mm thermal receipts & X/Z drawer readings</span>
                                    </li>
                                </ul>
                            </div>

                            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-emerald-600 group-hover:text-emerald-700">
                                <span>{user ? 'Launch POS Register' : 'Sign in to POS Register'}</span>
                                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                            </div>
                        </Link>

                        {/* Admin Hub Card */}
                        <Link
                            href={adminHref}
                            className="group rounded-2xl border border-slate-200/90 bg-white p-6 sm:p-7 flex flex-col justify-between no-underline hover:border-emerald-400 hover:shadow-md hover:shadow-emerald-500/5 transition-all"
                        >
                            <div>
                                <div className="flex items-center justify-between mb-5">
                                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                                        <LayoutDashboard className="h-5 w-5" />
                                    </div>
                                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                        Back Office
                                    </span>
                                </div>

                                <h2 className="text-lg font-bold text-slate-900 m-0">
                                    Admin & Inventory Hub
                                </h2>
                                <p className="text-xs sm:text-sm text-slate-500 mt-1.5 mb-4 leading-relaxed">
                                    Central management for medicine masterlists, batch expirations, grocery stock cards, shift audits, and BIR reports.
                                </p>

                                <ul className="space-y-1.5 m-0 p-0 list-none text-xs text-slate-600">
                                    <li className="flex items-center gap-2">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                                        <span>FEFO medicine batches & 30/60/90-day expiry alerts</span>
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                                        <span>Grocery stock-in/out adjustments & movement ledger</span>
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                                        <span>Printable A4 PDF & CSV sales and tax summaries</span>
                                    </li>
                                </ul>
                            </div>

                            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-emerald-600 group-hover:text-emerald-700">
                                <span>{user ? 'Open Admin Console' : 'Sign in to Admin Console'}</span>
                                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                            </div>
                        </Link>
                    </div>

                    {/* COMPACT CAPABILITY STRIP */}
                    <div className="max-w-4xl mx-auto rounded-2xl border border-slate-200/80 bg-white/80 p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                        {capabilities.map((cap) => {
                            const Icon = cap.icon;
                            return (
                                <div key={cap.title} className="flex items-start gap-3">
                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 mt-0.5">
                                        <Icon className="h-4 w-4" />
                                    </div>
                                    <div>
                                        <h3 className="text-xs font-bold text-slate-800 m-0">
                                            {cap.title}
                                        </h3>
                                        <p className="text-[11px] text-slate-500 leading-snug mt-0.5 m-0">
                                            {cap.detail}
                                        </p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </main>

            {/* MINIMALIST FOOTER */}
            <footer className="border-t border-slate-200/80 bg-white py-4 px-4 text-center text-xs text-slate-400">
                <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
                    <span>{APPLICATION_FOOTER_NAME} & Inventory System</span>
                    <span>RA 6675 Generics Act • RA 9994 / RA 10754 Compliant</span>
                </div>
            </footer>
        </div>
    );
}
