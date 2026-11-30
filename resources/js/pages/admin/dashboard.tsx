import React from 'react';
import { Head, Link } from '@inertiajs/react';
import AdminLayout from '@/layouts/admin-layout';
import {
    ArrowLeftRight,
    ArrowRight,
    Clock,
    FileSpreadsheet,
    Package,
    Percent,
    Pill,
    // ShoppingCart,
    TriangleAlert,
    Users,
} from 'lucide-react';

interface AdminDashboardProps {
    metrics: {
        totalCashiers: number;
        totalProducts: number;
        nearExpiryCount: number;
        todaySales: number;
    };
}

const peso = (value: number): string =>
    `₱${Number(value || 0).toLocaleString('en-PH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;

export default function AdminDashboard({ metrics }: AdminDashboardProps) {
    const quickModules = [
        {
            title: 'Product Masterlist',
            description:
                'Manage medicines, convenience groceries, medical supplies, multi-unit packaging, and tax/discount flags.',
            href: '/admin/products',
            cta: 'Open Masterlist',
            icon: Pill,
        },
        {
            title: 'Batches & Expiry (FEFO)',
            description:
                'Track lot numbers, expiry dates, quarantine controls, and First-Expired First-Out dispensing stock.',
            href: '/admin/batches',
            cta: 'Manage Batches',
            icon: Package,
        },
        {
            title: 'Stock In / Out Ledger',
            description:
                'Record grocery deliveries, damage/spoilage write-offs, physical count reconciliations, and stock cards.',
            href: '/admin/inventory-adjustments',
            cta: 'Open Stock Ledger',
            icon: ArrowLeftRight,
        },
        {
            title: 'Senior / PWD Discounts',
            description:
                'Configure RA 9994 & RA 10754 statutory 20% discount rules, 12% VAT exemptions, and audit logs.',
            href: '/admin/discounts',
            cta: 'Review Discounts',
            icon: Percent,
        },
        {
            title: 'Cashier Shifts (X / Z)',
            description:
                'Monitor open cash drawers, cash drops, denomination counts, and X/Z shift variance readings.',
            href: '/admin/shifts',
            cta: 'Audit Shifts',
            icon: Clock,
        },
        {
            title: 'Sales & Print Reports',
            description:
                'Generate A4 PDF and CSV reports for Daily/Period Sales, BIR VAT breakdowns, COGS, and invoices.',
            href: '/admin/reports',
            cta: 'View Reports',
            icon: FileSpreadsheet,
        },
    ];

    return (
        <AdminLayout
            breadcrumbs={[
                {
                    title: 'Dashboard',
                    href: '/admin/dashboard',
                },
            ]}
        >
            <Head title="Dashboard" />

            <div className="space-y-6">
                {/* MINIMALIST FRESH MINT HERO CARD */}
                <div className="rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50/80 via-white to-white p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 mb-2.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            FDA & BIR Compliant Pharmacy Hub
                        </div>
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 m-0">
                            Pharmacy & Retail Overview
                        </h1>
                        <p className="text-slate-500 text-sm mt-1 m-0 max-w-xl">
                            Monitor daily dispensing sales, FEFO batch expirations, stock movements, and statutory tax compliance.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <Link
                            href="/admin/reports"
                            style={{ color: '#ffffff' }}
                            className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white no-underline hover:bg-emerald-500 transition-colors shadow-2xs"
                        >
                            <FileSpreadsheet className="h-4 w-4" />
                            Sales & Tax Reports
                        </Link>
                        {/* POS link commented out for Admin role separation:
                        <Link
                            href="/cashier/pos"
                            className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors shadow-2xs"
                        >
                            <ShoppingCart className="h-4 w-4" />
                            Launch POS Terminal
                        </Link>
                        */}
                    </div>
                </div>

                {/* CLEAN MINIMALIST KPI STRIP */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">
                                Today&apos;s Net Sales
                            </span>
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 text-xs font-bold">
                                ₱
                            </span>
                        </div>
                        <p className="mt-3 mb-1 text-2xl font-bold tracking-tight text-slate-900 font-mono">
                            {peso(metrics?.todaySales || 0)}
                        </p>
                        <p className="m-0 text-xs text-slate-400">
                            Completed POS transactions today
                        </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">
                                Catalog Items
                            </span>
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                                <Pill className="h-4 w-4" />
                            </span>
                        </div>
                        <p className="mt-3 mb-1 text-2xl font-bold tracking-tight text-slate-900 font-mono">
                            {metrics?.totalProducts || 0}
                        </p>
                        <p className="m-0 text-xs text-slate-400">
                            Medicines, groceries & supplies
                        </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">
                                Cashier Accounts
                            </span>
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                                <Users className="h-4 w-4" />
                            </span>
                        </div>
                        <p className="mt-3 mb-1 text-2xl font-bold tracking-tight text-slate-900 font-mono">
                            {metrics?.totalCashiers || 0}
                        </p>
                        <p className="m-0 text-xs text-slate-400">
                            Registered POS operators
                        </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200/80 bg-white p-5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">
                                Near-Expiry Batches
                            </span>
                            <span
                                className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                                    (metrics?.nearExpiryCount || 0) > 0
                                        ? 'bg-amber-50 text-amber-600'
                                        : 'bg-emerald-50 text-emerald-600'
                                }`}
                            >
                                <TriangleAlert className="h-4 w-4" />
                            </span>
                        </div>
                        <p
                            className={`mt-3 mb-1 text-2xl font-bold tracking-tight font-mono ${
                                (metrics?.nearExpiryCount || 0) > 0
                                    ? 'text-amber-600'
                                    : 'text-slate-900'
                            }`}
                        >
                            {metrics?.nearExpiryCount || 0}
                        </p>
                        <p className="m-0 text-xs text-slate-400">
                            FEFO lots expiring within ≤ 90 days
                        </p>
                    </div>
                </div>

                {/* QUICK MODULE ACCESS GRID */}
                <div>
                    <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400 mb-3">
                        Modules & Operations
                    </h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {quickModules.map((mod) => {
                            const Icon = mod.icon;
                            return (
                                <Link
                                    key={mod.href}
                                    href={mod.href}
                                    className="group rounded-2xl border border-slate-200/80 bg-white p-5 flex flex-col justify-between hover:border-emerald-300 hover:shadow-xs transition-all"
                                >
                                    <div>
                                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white transition-colors mb-3.5">
                                            <Icon className="h-4 w-4" />
                                        </div>
                                        <h3 className="font-semibold text-sm text-slate-900 m-0">
                                            {mod.title}
                                        </h3>
                                        <p className="text-slate-500 text-xs leading-relaxed mt-1.5 m-0">
                                            {mod.description}
                                        </p>
                                    </div>

                                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-emerald-600 group-hover:text-emerald-700">
                                        <span>{mod.cta}</span>
                                        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                                    </div>
                                </Link>
                            );
                        })}
                    </div>
                </div>
            </div>
        </AdminLayout>
    );
}
