import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import {
    ArrowLeftRight,
    Boxes,
    ChevronRight,
    ClipboardList,
    Clock,
    FileSpreadsheet,
    FolderTree,
    KeyRound,
    LayoutDashboard,
    LogOut,
    MapPin,
    Menu,
    Package,
    PanelLeftClose,
    PanelLeftOpen,
    Percent,
    Pill,
    Settings,
    // ShoppingCart,
    Users,
    X,
} from 'lucide-react';
import ChangePasswordModal from '@/components/change-password-modal';
import PharmaLogo from '@/components/pharma-logo';
import type { BreadcrumbItem, User } from '@/types';

export interface AdminLayoutProps {
    children: React.ReactNode;
    breadcrumbs?: BreadcrumbItem[];
}

interface NavItem {
    key: string;
    label: string;
    href?: string;
    icon: React.ComponentType<{ className?: string }>;
    disabled?: boolean;
    badge?: string;
}

interface NavSection {
    title: string;
    items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
    {
        title: 'Overview',
        items: [
            {
                key: '/admin/dashboard',
                label: 'Dashboard',
                href: '/admin/dashboard',
                icon: LayoutDashboard,
            },
            // Commented out so Admin accounts do not launch POS / open shift drawers:
            // {
            //     key: '/cashier/pos',
            //     label: 'POS Terminal',
            //     href: '/cashier/pos',
            //     icon: ShoppingCart,
            // },
        ],
    },
    {
        title: 'Catalog & Stock',
        items: [
            {
                key: '/admin/uom',
                label: 'Units of Measure',
                href: '/admin/uom',
                icon: Boxes,
            },
            {
                key: '/admin/categories',
                label: 'Categories',
                href: '/admin/categories',
                icon: FolderTree,
            },
            {
                key: '/admin/locations',
                label: 'Shelf Locations',
                href: '/admin/locations',
                icon: MapPin,
            },
            {
                key: '/admin/products',
                label: 'Product Masterlist',
                href: '/admin/products',
                icon: Pill,
            },
            {
                key: '/admin/batches',
                label: 'Batches & Expiry',
                href: '/admin/batches',
                icon: Package,
            },
            {
                key: '/admin/inventory-adjustments',
                label: 'Stock In / Out',
                href: '/admin/inventory-adjustments',
                icon: ArrowLeftRight,
            },
        ],
    },
    {
        title: 'Operations & Reports',
        items: [
            {
                key: '/admin/discounts',
                label: 'SC / PWD Discounts',
                href: '/admin/discounts',
                icon: Percent,
            },
            {
                key: '/admin/shifts',
                label: 'Cashier Shifts (X/Z)',
                href: '/admin/shifts',
                icon: Clock,
            },
            {
                key: '/admin/reports',
                label: 'Sales & Print Reports',
                href: '/admin/reports',
                icon: FileSpreadsheet,
            },
            {
                key: '/admin/inventory-reports',
                label: 'Inventory Reports',
                href: '/admin/inventory-reports',
                icon: ClipboardList,
            },
            {
                key: '/admin/staff',
                label: 'Staff & Cashiers',
                href: '/admin/staff',
                icon: Users,
            },
        ],
    },
];

interface AdminShellContextValue {
    setBreadcrumbs: (items: BreadcrumbItem[]) => void;
}

const AdminShellContext = createContext<AdminShellContextValue | null>(null);

const SIDEBAR_STORAGE_KEY = 'sam_admin_sidebar_collapsed';

function areBreadcrumbsEqual(a: BreadcrumbItem[], b: BreadcrumbItem[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
        if (a[i].title !== b[i].title || a[i].href !== b[i].href) {
            return false;
        }
    }
    return true;
}

function normalizePath(rawUrl: string): string {
    if (!rawUrl) return '/';
    try {
        const clean = rawUrl.startsWith('http')
            ? new URL(rawUrl).pathname
            : rawUrl.split('?')[0].split('#')[0];
        return clean.replace(/\/+$/, '') || '/';
    } catch {
        return rawUrl.split('?')[0].split('#')[0] || '/';
    }
}

export function AdminShell({
    children,
    initialBreadcrumbs = [],
}: {
    children: React.ReactNode;
    initialBreadcrumbs?: BreadcrumbItem[];
}) {
    const [collapsed, setCollapsed] = useState<boolean>(() => {
        if (typeof window === 'undefined') return false;
        return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    });
    const [mobileOpen, setMobileOpen] = useState<boolean>(false);
    const [userMenuOpen, setUserMenuOpen] = useState<boolean>(false);
    const [passwordModalOpen, setPasswordModalOpen] = useState<boolean>(false);
    const [breadcrumbs, setBreadcrumbsState] = useState<BreadcrumbItem[]>(initialBreadcrumbs);
    const [pendingPath, setPendingPath] = useState<string | null>(null);
    const userMenuRef = useRef<HTMLDivElement>(null);

    const page = usePage<{ auth?: { user?: User } }>();
    const user = page.props.auth?.user;
    const currentUrlPath = normalizePath(
        page.url || (typeof window !== 'undefined' ? window.location.pathname : '/')
    );
    const activePath = pendingPath ?? currentUrlPath;

    const setBreadcrumbs = React.useCallback((next: BreadcrumbItem[]) => {
        setBreadcrumbsState((prev) => (areBreadcrumbsEqual(prev, next) ? prev : next));
    }, []);

    const toggleDesktopCollapsed = () => {
        setCollapsed((prev) => {
            const next = !prev;
            if (typeof window !== 'undefined') {
                window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
            }
            return next;
        });
    };

    // Clear optimistic pending path only once the new URL has actually committed in React
    useEffect(() => {
        setPendingPath(null);
        setMobileOpen(false);
        setUserMenuOpen(false);
    }, [currentUrlPath]);

    // Only revert pending highlight if navigation errored out without completing
    useEffect(() => {
        const removeError = router.on('error', () => setPendingPath(null));
        return () => {
            removeError();
        };
    }, []);

    // Lightweight outside-click handler only while user dropdown is open
    useEffect(() => {
        if (!userMenuOpen) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
                setUserMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [userMenuOpen]);

    const handleLogout = () => {
        setUserMenuOpen(false);
        router.post('/logout');
    };

    const isItemActive = (key: string): boolean => {
        return activePath === key || activePath.startsWith(`${key}/`);
    };

    const renderNavContent = (isCompact: boolean, isMobileDrawer: boolean = false) => (
        <div className="flex h-full flex-col bg-white select-none">
            {/* Brand Header */}
            <div
                className={`flex h-16 shrink-0 items-center border-b border-slate-100 ${
                    isCompact ? 'justify-center px-2' : 'justify-between px-4'
                }`}
            >
                <Link
                    href="/admin/dashboard"
                    onClick={() => isMobileDrawer && setMobileOpen(false)}
                    className="flex items-center overflow-hidden"
                >
                    <PharmaLogo variant="dark" collapsed={isCompact} />
                </Link>

                {isMobileDrawer && (
                    <button
                        type="button"
                        onClick={() => setMobileOpen(false)}
                        aria-label="Close navigation menu"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                        <X className="h-4 w-4" />
                    </button>
                )}
            </div>

            {/* Navigation Links */}
            <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 space-y-5">
                {NAV_SECTIONS.map((section) => (
                    <div key={section.title}>
                        {!isCompact && (
                            <div className="px-2.5 pb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                                {section.title}
                            </div>
                        )}

                        <ul className="space-y-0.5 m-0 p-0 list-none">
                            {section.items.map((item) => {
                                const Icon = item.icon;
                                const active = isItemActive(item.key);

                                if (item.disabled || !item.href) {
                                    return (
                                        <li key={item.key}>
                                            <span
                                                title={isCompact ? `${item.label} (Coming Soon)` : undefined}
                                                className={`flex items-center rounded-lg py-2 text-[13px] font-medium text-slate-400/80 cursor-not-allowed ${
                                                    isCompact ? 'justify-center px-2' : 'justify-between px-2.5'
                                                }`}
                                            >
                                                <span className="flex items-center gap-2.5 truncate">
                                                    <Icon className="h-[17px] w-[17px] shrink-0 text-slate-300" />
                                                    {!isCompact && <span className="truncate">{item.label}</span>}
                                                </span>
                                                {!isCompact && item.badge && (
                                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-400 uppercase">
                                                        {item.badge}
                                                    </span>
                                                )}
                                            </span>
                                        </li>
                                    );
                                }

                                return (
                                    <li key={item.key}>
                                        <Link
                                            href={item.href}
                                            title={isCompact ? item.label : undefined}
                                            aria-current={active ? 'page' : undefined}
                                            onClick={() => {
                                                setPendingPath(item.key);
                                                if (isMobileDrawer) setMobileOpen(false);
                                            }}
                                            style={
                                                active
                                                    ? { backgroundColor: '#059669', color: '#ffffff' }
                                                    : { color: '#475569' }
                                            }
                                            className={`group relative flex items-center rounded-xl py-2.5 text-[13px] no-underline transition-colors duration-150 ${
                                                isCompact ? 'justify-center px-2' : 'gap-2.5 px-3'
                                            } ${
                                                active
                                                    ? 'bg-emerald-600 font-semibold text-white! hover:text-white! focus:!text-white active:!text-white shadow-sm shadow-emerald-600/25'
                                                    : 'font-medium text-slate-600 hover:bg-emerald-50 hover:text-emerald-800! active:!text-emerald-900'
                                            }`}
                                        >
                                            <Icon
                                                className={`h-4.25 w-4.25 shrink-0 ${
                                                    active
                                                        ? 'text-white!'
                                                        : 'text-slate-400 group-hover:text-emerald-600'
                                                }`}
                                            />
                                            {!isCompact && (
                                                <span
                                                    className={`truncate flex-1 ${
                                                        active ? 'text-white!' : ''
                                                    }`}
                                                >
                                                    {item.label}
                                                </span>
                                            )}
                                            {!isCompact && active && (
                                                <span className="h-1.5 w-1.5 rounded-full bg-white/90 shrink-0" />
                                            )}
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                ))}
            </nav>

            {/* Bottom Business / Website Settings Link */}
            <div className="shrink-0 border-t border-slate-100 p-3">
                <Link
                    href="/admin/settings"
                    title={isCompact ? 'Business Settings' : undefined}
                    aria-current={isItemActive('/admin/settings') ? 'page' : undefined}
                    onClick={() => {
                        setPendingPath('/admin/settings');
                        if (isMobileDrawer) setMobileOpen(false);
                    }}
                    style={
                        isItemActive('/admin/settings')
                            ? { backgroundColor: '#059669', color: '#ffffff' }
                            : { color: '#475569' }
                    }
                    className={`group flex items-center rounded-xl py-2.5 text-[13px] no-underline transition-colors duration-150 ${
                        isCompact ? 'justify-center px-2' : 'gap-2.5 px-3'
                    } ${
                        isItemActive('/admin/settings')
                            ? 'bg-emerald-600 font-semibold !text-white hover:!text-white focus:!text-white active:!text-white shadow-sm shadow-emerald-600/25'
                            : 'font-medium text-slate-600 hover:bg-emerald-50 hover:!text-emerald-800 active:!text-emerald-900'
                    }`}
                >
                    <Settings
                        className={`h-[17px] w-[17px] shrink-0 ${
                            isItemActive('/admin/settings')
                                ? '!text-white'
                                : 'text-slate-400 group-hover:text-emerald-600'
                        }`}
                    />
                    {!isCompact && (
                        <span
                            className={`truncate flex-1 ${
                                isItemActive('/admin/settings') ? '!text-white' : ''
                            }`}
                        >
                            Business Settings
                        </span>
                    )}
                    {!isCompact && isItemActive('/admin/settings') && (
                        <span className="h-1.5 w-1.5 rounded-full bg-white/90 shrink-0" />
                    )}
                </Link>
            </div>
        </div>
    );

    return (
        <AdminShellContext.Provider value={{ setBreadcrumbs }}>
            <div className="min-h-screen w-full bg-[#F8FAFC] print:bg-white font-sans text-slate-900">
                {/* DESKTOP SIDEBAR (CSS-DRIVEN, ZERO JS RESIZE LISTENER) */}
                <aside
                    className={`fixed inset-y-0 left-0 z-30 hidden lg:flex flex-col border-r border-slate-200/80 bg-white transition-[width] duration-200 ease-out print:hidden ${
                        collapsed ? 'w-[72px]' : 'w-[244px]'
                    }`}
                >
                    {renderNavContent(collapsed, false)}
                </aside>

                {/* MOBILE DRAWER (ONLY MOUNTED WHEN OPEN) */}
                {mobileOpen && (
                    <div className="fixed inset-0 z-40 flex lg:hidden print:hidden">
                        <div
                            className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
                            onClick={() => setMobileOpen(false)}
                        />
                        <aside className="relative z-10 flex h-full w-[264px] max-w-[82vw] flex-col border-r border-slate-200 bg-white shadow-xl">
                            {renderNavContent(false, true)}
                        </aside>
                    </div>
                )}

                {/* MAIN WORKSPACE */}
                <div
                    className={`flex min-h-screen flex-col transition-[padding-left] duration-200 ease-out print:!pl-0 ${
                        collapsed ? 'lg:pl-[72px]' : 'lg:pl-[244px]'
                    }`}
                >
                    {/* MINIMALIST TOP HEADER */}
                    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 sm:px-6 backdrop-blur-xs print:hidden">
                        <div className="flex items-center gap-2.5 min-w-0">
                            {/* Mobile Hamburger */}
                            <button
                                type="button"
                                onClick={() => setMobileOpen(true)}
                                aria-label="Open navigation menu"
                                className="flex lg:hidden h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                                <Menu className="h-5 w-5" />
                            </button>

                            {/* Desktop Collapse Toggle */}
                            <button
                                type="button"
                                onClick={toggleDesktopCollapsed}
                                title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                                aria-label="Toggle sidebar width"
                                className="hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer"
                            >
                                {collapsed ? (
                                    <PanelLeftOpen className="h-4 w-4" />
                                ) : (
                                    <PanelLeftClose className="h-4 w-4" />
                                )}
                            </button>

                            <div className="flex lg:hidden items-center">
                                <Link href="/admin/dashboard" className="flex items-center">
                                    <PharmaLogo variant="dark" collapsed={true} />
                                </Link>
                            </div>

                            {/* Minimalist Breadcrumb */}
                            <nav
                                aria-label="Breadcrumb"
                                className="hidden sm:flex items-center gap-1.5 text-[13px] min-w-0 truncate"
                            >
                                <Link
                                    href="/admin/dashboard"
                                    className="font-medium text-slate-400 hover:text-emerald-600 transition-colors"
                                >
                                    Admin
                                </Link>
                                {breadcrumbs.map((crumb, idx) => {
                                    const isLast = idx === breadcrumbs.length - 1;
                                    const href = typeof crumb.href === 'string' ? crumb.href : undefined;

                                    return (
                                        <React.Fragment key={`${crumb.title}-${idx}`}>
                                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                                            {href && !isLast ? (
                                                <Link
                                                    href={href}
                                                    className="font-medium text-slate-500 hover:text-emerald-600 truncate"
                                                >
                                                    {crumb.title}
                                                </Link>
                                            ) : (
                                                <span className="font-semibold text-slate-800 truncate">
                                                    {crumb.title}
                                                </span>
                                            )}
                                        </React.Fragment>
                                    );
                                })}
                            </nav>
                        </div>

                        {/* Right Header Controls */}
                        <div className="flex items-center gap-2.5 shrink-0">
                            {/* POS link commented out for Admin role separation:
                            <Link
                                href="/cashier/pos"
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors shadow-2xs"
                            >
                                <ShoppingCart className="h-3.5 w-3.5" />
                                <span className="hidden md:inline">Open</span> POS
                            </Link>

                            <div className="hidden sm:block h-5 w-px bg-slate-200/80" />
                            */}

                            {/* Lightweight User Dropdown */}
                            <div className="relative" ref={userMenuRef}>
                                <button
                                    type="button"
                                    onClick={() => setUserMenuOpen((prev) => !prev)}
                                    className="flex items-center gap-2.5 rounded-xl py-1 px-2 hover:bg-slate-50 transition-colors cursor-pointer"
                                >
                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700 ring-1 ring-emerald-500/20">
                                        {user?.name ? user.name.charAt(0).toUpperCase() : 'A'}
                                    </div>
                                    <div className="hidden md:block text-left leading-tight">
                                        <span className="block max-w-[130px] truncate text-xs font-semibold text-slate-800">
                                            {user?.name || 'Admin'}
                                        </span>
                                        <span className="block text-[10px] font-medium text-emerald-600">
                                            Administrator
                                        </span>
                                    </div>
                                </button>

                                {userMenuOpen && (
                                    <div className="absolute right-0 mt-2 w-56 origin-top-right rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg z-50">
                                        <div className="px-2.5 py-2 border-b border-slate-100">
                                            <p className="m-0 text-xs font-semibold text-slate-900 truncate">
                                                {user?.name}
                                            </p>
                                            <p className="m-0 mt-0.5 text-[11px] text-slate-500 truncate">
                                                {user?.email}
                                            </p>
                                            <span className="mt-1.5 inline-block rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                                Pharmacy Admin
                                            </span>
                                        </div>

                                        <div className="py-1">
                                            <Link
                                                href="/admin/settings"
                                                onClick={() => setUserMenuOpen(false)}
                                                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 no-underline"
                                            >
                                                <Settings className="h-3.5 w-3.5 text-slate-400" />
                                                Business Settings
                                            </Link>
                                            <Link
                                                href="/admin/staff"
                                                onClick={() => setUserMenuOpen(false)}
                                                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 no-underline"
                                            >
                                                <Users className="h-3.5 w-3.5 text-slate-400" />
                                                Staff & Cashiers
                                            </Link>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setUserMenuOpen(false);
                                                    setPasswordModalOpen(true);
                                                }}
                                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                                            >
                                                <KeyRound className="h-3.5 w-3.5 text-slate-400" />
                                                Change Password
                                            </button>
                                            {/* POS link commented out for Admin role separation:
                                            <Link
                                                href="/cashier/pos"
                                                onClick={() => setUserMenuOpen(false)}
                                                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 no-underline"
                                            >
                                                <ShoppingCart className="h-3.5 w-3.5 text-slate-400" />
                                                Launch POS Terminal
                                            </Link>
                                            */}
                                        </div>

                                        <div className="border-t border-slate-100 pt-1">
                                            <button
                                                type="button"
                                                onClick={handleLogout}
                                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                                            >
                                                <LogOut className="h-3.5 w-3.5" />
                                                Sign Out
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </header>

                    {/* MAIN PAGE CONTENT */}
                    <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 print:p-0 print:max-w-none min-w-0">
                        {children}
                    </main>
                </div>

                <ChangePasswordModal
                    open={passwordModalOpen}
                    onClose={() => setPasswordModalOpen(false)}
                />
            </div>
        </AdminShellContext.Provider>
    );
}

/**
 * Page-level wrapper: if rendered inside the persistent AdminShell (mounted once by Inertia),
 * it syncs breadcrumbs without remounting the sidebar. Otherwise renders AdminShell directly.
 */
export default function AdminLayout({ children, breadcrumbs = [] }: AdminLayoutProps) {
    const shell = useContext(AdminShellContext);

    useEffect(() => {
        if (shell) {
            shell.setBreadcrumbs(breadcrumbs);
        }
    }, [shell, breadcrumbs]);

    if (shell) {
        return <>{children}</>;
    }

    return <AdminShell initialBreadcrumbs={breadcrumbs}>{children}</AdminShell>;
}
