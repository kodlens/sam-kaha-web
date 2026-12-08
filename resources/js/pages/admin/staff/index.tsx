import React, { useState } from 'react';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    Avatar,
    Button,
    Card,
    Input,
    Modal,
    Popconfirm,
    Radio,
    Segmented,
    Select,
    Space,
    Switch,
    Table,
    Tag,
    Tooltip,
    message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
    CheckCircleFilled,
    ClockCircleFilled,
    DeleteOutlined,
    EditOutlined,
    KeyOutlined,
    LockOutlined,
    MailOutlined,
    PhoneOutlined,
    PlusOutlined,
    ReloadOutlined,
    SafetyCertificateOutlined,
    SearchOutlined,
    TeamOutlined,
    UserAddOutlined,
    UserOutlined,
} from '@ant-design/icons';
import AdminLayout from '@/layouts/admin-layout';
import type { User, UserRole, UserStatus } from '@/types';

interface StaffMember {
    id: number;
    fname: string | null;
    mname: string | null;
    lname: string | null;
    name: string;
    sex: string | null;
    email: string;
    phone: string | null;
    role: UserRole;
    status: UserStatus;
    pin: string | null;
    shifts_count: number;
    transactions_count: number;
    open_shift_id: number | null;
    created_at: string | null;
}

interface StaffPageProps {
    staff: StaffMember[];
    counts: {
        all: number;
        admins: number;
        cashiers: number;
        active: number;
        inactive: number;
        open_shifts: number;
    };
    filters: {
        search: string;
        role: string;
        status: string;
    };
}

interface FlashPageProps {
    auth?: {
        user?: User;
    };
    flash?: {
        success?: string;
        error?: string;
    };
    [key: string]: unknown;
}

export default function StaffIndex({ staff, counts, filters }: StaffPageProps) {
    const page = usePage<FlashPageProps>();
    const currentUserId = page.props.auth?.user?.id;

    const [search, setSearch] = useState<string>(filters.search || '');
    const [roleFilter, setRoleFilter] = useState<string>(filters.role || 'all');
    const [statusFilter, setStatusFilter] = useState<string>(
        filters.status || '',
    );

    const [isFormModalOpen, setIsFormModalOpen] = useState<boolean>(false);
    const [editingMember, setEditingMember] = useState<StaffMember | null>(
        null,
    );

    const [resetTarget, setResetTarget] = useState<StaffMember | null>(null);

    const {
        data,
        setData,
        post,
        put,
        processing,
        errors,
        reset,
        clearErrors,
        setError,
    } = useForm<{
        fname: string;
        mname: string;
        lname: string;
        sex: string;
        email: string;
        phone: string;
        role: UserRole;
        status: UserStatus;
        pin: string;
        password: string;
        password_confirmation: string;
    }>({
        fname: '',
        mname: '',
        lname: '',
        sex: 'female',
        email: '',
        phone: '',
        role: 'cashier',
        status: 'active',
        pin: '',
        password: '',
        password_confirmation: '',
    });

    const resetPwdForm = useForm({
        password: '',
        password_confirmation: '',
    });

    const runFilter = (overrides?: {
        search?: string;
        role?: string;
        status?: string;
    }) => {
        const nextSearch =
            overrides?.search !== undefined ? overrides.search : search;
        const nextRole =
            overrides?.role !== undefined ? overrides.role : roleFilter;
        const nextStatus =
            overrides?.status !== undefined ? overrides.status : statusFilter;

        router.get(
            '/admin/staff',
            {
                search: nextSearch || undefined,
                role: nextRole && nextRole !== 'all' ? nextRole : undefined,
                status: nextStatus || undefined,
            },
            { preserveState: true, replace: true },
        );
    };

    const handleRoleTabChange = (val: string | number) => {
        const nextRole = String(val);
        setRoleFilter(nextRole);
        runFilter({ role: nextRole });
    };

    const handleResetFilters = () => {
        setSearch('');
        setRoleFilter('all');
        setStatusFilter('');
        router.get('/admin/staff', {}, { preserveState: true, replace: true });
    };

    const openCreateModal = (presetRole?: UserRole) => {
        const defaultRole: UserRole =
            presetRole ||
            (roleFilter === 'admin' || roleFilter === 'cashier'
                ? roleFilter
                : 'cashier');

        setEditingMember(null);
        clearErrors();
        reset();
        setData({
            fname: '',
            mname: '',
            lname: '',
            sex: 'female',
            email: '',
            phone: '',
            role: defaultRole,
            status: 'active',
            pin: '',
            password: '',
            password_confirmation: '',
        });
        setIsFormModalOpen(true);
    };

    const openEditModal = (member: StaffMember) => {
        setEditingMember(member);
        clearErrors();
        setData({
            fname: member.fname || member.name.split(' ')[0] || '',
            mname: member.mname || '',
            lname:
                member.lname || member.name.split(' ').slice(1).join(' ') || '',
            sex: member.sex || 'female',
            email: member.email,
            phone: member.phone || '',
            role: member.role,
            status: member.status,
            pin: member.pin || '',
            password: '',
            password_confirmation: '',
        });
        setIsFormModalOpen(true);
    };

    const openResetPasswordModal = (member: StaffMember) => {
        resetPwdForm.reset();
        resetPwdForm.clearErrors();
        setResetTarget(member);
    };

    const handleFormSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        clearErrors();

        if (!editingMember || data.password.trim() !== '') {
            if (data.password.length < 4) {
                setError('password', 'Password must be at least 4 characters.');
                return;
            }
            if (data.password !== data.password_confirmation) {
                setError(
                    'password_confirmation',
                    'Password confirmation does not match.',
                );
                return;
            }
        }

        if (editingMember) {
            put(`/admin/staff/${editingMember.id}`, {
                preserveScroll: true,
                onSuccess: (nextPage) => {
                    const flash = (nextPage.props as FlashPageProps).flash;
                    if (flash?.error) {
                        message.error(flash.error);
                        return;
                    }
                    message.success(
                        flash?.success ||
                            `Account '${data.fname} ${data.lname}' updated.`,
                    );
                    setIsFormModalOpen(false);
                },
            });
        } else {
            post('/admin/staff', {
                preserveScroll: true,
                onSuccess: (nextPage) => {
                    const flash = (nextPage.props as FlashPageProps).flash;
                    if (flash?.error) {
                        message.error(flash.error);
                        return;
                    }
                    message.success(
                        flash?.success ||
                            `Account '${data.fname} ${data.lname}' created.`,
                    );
                    setIsFormModalOpen(false);
                },
            });
        }
    };

    const handleResetPasswordSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!resetTarget) return;

        resetPwdForm.clearErrors();
        if (resetPwdForm.data.password.length < 4) {
            resetPwdForm.setError(
                'password',
                'New password must be at least 4 characters.',
            );
            return;
        }

        if (
            resetPwdForm.data.password !==
            resetPwdForm.data.password_confirmation
        ) {
            resetPwdForm.setError(
                'password_confirmation',
                'Password confirmation does not match.',
            );
            return;
        }

        resetPwdForm.put(`/admin/staff/${resetTarget.id}/password`, {
            preserveScroll: true,
            onSuccess: (nextPage) => {
                const flash = (nextPage.props as FlashPageProps).flash;
                if (flash?.error) {
                    message.error(flash.error);
                    return;
                }
                message.success(
                    flash?.success ||
                        `Password for '${resetTarget.name}' has been reset.`,
                );
                resetPwdForm.reset();
                setResetTarget(null);
            },
        });
    };

    const handleToggleStatus = (member: StaffMember) => {
        router.patch(
            `/admin/staff/${member.id}/toggle`,
            {},
            {
                preserveScroll: true,
                onSuccess: (nextPage) => {
                    const flash = (nextPage.props as FlashPageProps).flash;
                    if (flash?.error) {
                        message.error(flash.error);
                    } else {
                        message.success(
                            flash?.success ||
                                `Status for '${member.name}' updated.`,
                        );
                    }
                },
            },
        );
    };

    const handleDelete = (member: StaffMember) => {
        router.delete(`/admin/staff/${member.id}`, {
            preserveScroll: true,
            onSuccess: (nextPage) => {
                const flash = (nextPage.props as FlashPageProps).flash;
                if (flash?.error) {
                    message.error(flash.error);
                } else {
                    message.success(
                        flash?.success || `Account '${member.name}' deleted.`,
                    );
                }
            },
        });
    };

    const columns: ColumnsType<StaffMember> = [
        {
            title: 'Staff Member',
            dataIndex: 'name',
            key: 'name',
            render: (_: string, record: StaffMember) => {
                const isSelf = record.id === currentUserId;

                return (
                    <div className="flex items-start gap-3">
                        <Avatar
                            className={`mt-0.5 h-9 w-9 shrink-0 font-bold ${
                                record.role === 'admin'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-cyan-600 text-white'
                            }`}
                        >
                            {record.name
                                ? record.name.charAt(0).toUpperCase()
                                : 'U'}
                        </Avatar>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-sm font-extrabold text-slate-900">
                                    {record.name}
                                </span>
                                {isSelf && (
                                    <Tag
                                        color="emerald"
                                        className="m-0 text-[10px] font-bold uppercase"
                                    >
                                        You
                                    </Tag>
                                )}
                                {record.open_shift_id && (
                                    <Tag
                                        color="processing"
                                        icon={<ClockCircleFilled />}
                                        className="m-0 text-[10px] font-bold"
                                    >
                                        Shift #{record.open_shift_id} Open
                                    </Tag>
                                )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                <span>{record.email}</span>
                                {record.phone && (
                                    <span className="text-slate-400">
                                        • {record.phone}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                );
            },
        },
        {
            title: 'Role',
            dataIndex: 'role',
            key: 'role',
            width: 150,
            render: (role: UserRole) =>
                role === 'admin' ? (
                    <Tag
                        color="geekblue"
                        icon={<SafetyCertificateOutlined />}
                        className="px-2 py-0.5 text-xs font-bold"
                    >
                        Administrator
                    </Tag>
                ) : (
                    <Tag
                        color="cyan"
                        icon={<UserOutlined />}
                        className="px-2 py-0.5 text-xs font-bold"
                    >
                        Cashier
                    </Tag>
                ),
        },
        {
            title: 'Override / Staff PIN',
            dataIndex: 'pin',
            key: 'pin',
            width: 150,
            render: (pin: string | null, record: StaffMember) =>
                pin ? (
                    <div className="flex items-center gap-1.5">
                        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                            {pin}
                        </span>
                        {record.role === 'admin' && (
                            <Tooltip title="Used to authorize Cashier Cash Drops & Payouts">
                                <span className="text-[10px] font-semibold text-emerald-700">
                                    Mgr
                                </span>
                            </Tooltip>
                        )}
                    </div>
                ) : (
                    <span className="text-xs text-slate-400">None</span>
                ),
        },
        {
            title: 'POS Activity',
            key: 'activity',
            width: 175,
            render: (_: unknown, record: StaffMember) => (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-700">
                        {record.shifts_count}{' '}
                        <span className="font-sans font-normal text-slate-500">
                            {record.shifts_count === 1 ? 'shift' : 'shifts'}
                        </span>
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-700">
                        {record.transactions_count}{' '}
                        <span className="font-sans font-normal text-slate-500">
                            {record.transactions_count === 1 ? 'sale' : 'sales'}
                        </span>
                    </span>
                </div>
            ),
        },
        {
            title: 'Access Status',
            dataIndex: 'status',
            key: 'status',
            width: 145,
            render: (status: UserStatus, record: StaffMember) => {
                const isActive = status === 'active';
                const isSelf = record.id === currentUserId;
                const hasOpenShift = Boolean(record.open_shift_id);
                const disableToggle = isSelf || (isActive && hasOpenShift);

                const tooltipMsg = isSelf
                    ? 'You cannot deactivate your own signed-in account.'
                    : isActive && hasOpenShift
                      ? `Close Shift #${record.open_shift_id} before deactivating this cashier.`
                      : isActive
                        ? 'Click to deactivate login access'
                        : 'Click to reactivate login access';

                return (
                    <Tooltip title={tooltipMsg}>
                        <div className="inline-flex items-center gap-2">
                            <Switch
                                size="small"
                                checked={isActive}
                                disabled={disableToggle}
                                onChange={() => handleToggleStatus(record)}
                                className={
                                    isActive ? 'bg-emerald-600' : 'bg-slate-300'
                                }
                            />
                            <span
                                className={`text-xs font-semibold ${
                                    isActive
                                        ? 'text-emerald-700'
                                        : 'text-slate-400'
                                }`}
                            >
                                {isActive ? 'Active' : 'Inactive'}
                            </span>
                        </div>
                    </Tooltip>
                );
            },
        },
        {
            title: 'Actions',
            key: 'actions',
            align: 'right',
            width: 150,
            render: (_: unknown, record: StaffMember) => {
                const isSelf = record.id === currentUserId;
                const hasHistory =
                    record.shifts_count > 0 || record.transactions_count > 0;

                return (
                    <Space size="small">
                        <Tooltip title="Edit Account Details">
                            <Button
                                type="text"
                                icon={
                                    <EditOutlined className="text-slate-600 hover:text-emerald-600" />
                                }
                                onClick={() => openEditModal(record)}
                            />
                        </Tooltip>

                        <Tooltip title="Reset Password">
                            <Button
                                type="text"
                                icon={
                                    <KeyOutlined className="text-amber-600 hover:text-amber-500" />
                                }
                                onClick={() => openResetPasswordModal(record)}
                            />
                        </Tooltip>

                        {isSelf || hasHistory ? (
                            <Tooltip
                                title={
                                    isSelf
                                        ? 'You cannot delete your own signed-in account.'
                                        : 'Has recorded shifts or sales. Toggle status to Inactive instead to preserve audit history.'
                                }
                            >
                                <Button
                                    type="text"
                                    danger
                                    disabled
                                    icon={<DeleteOutlined />}
                                />
                            </Tooltip>
                        ) : (
                            <Popconfirm
                                title="Delete User Account?"
                                description={`Permanently delete '${record.name}'?`}
                                onConfirm={() => handleDelete(record)}
                                okText="Yes, Delete"
                                cancelText="Cancel"
                                okButtonProps={{ danger: true }}
                            >
                                <Tooltip title="Delete Unused Account">
                                    <Button
                                        type="text"
                                        danger
                                        icon={<DeleteOutlined />}
                                    />
                                </Tooltip>
                            </Popconfirm>
                        )}
                    </Space>
                );
            },
        },
    ];

    return (
        <AdminLayout
            breadcrumbs={[
                {
                    title: 'Staff & Cashiers',
                    href: '/admin/staff',
                },
            ]}
        >
            <Head title="Staff & Cashiers" />

            <div className="space-y-5">
                {/* PAGE HEADER */}
                <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
                    <div>
                        <div className="mb-1 flex items-center gap-2">
                            <Tag
                                color="emerald"
                                className="m-0 text-[10px] font-bold uppercase"
                            >
                                Access & Security
                            </Tag>
                            <span className="text-xs font-semibold text-slate-400">
                                Role-Based POS Accounts
                            </span>
                        </div>
                        <h1 className="m-0 text-xl font-extrabold text-slate-900 sm:text-2xl">
                            Staff & Cashiers Management
                        </h1>
                        <p className="m-0 mt-0.5 text-xs text-slate-500 sm:text-sm">
                            Create cashier and administrator accounts, reset
                            forgotten passwords, manage Manager Override PINs,
                            and control terminal sign-in access.
                        </p>
                    </div>

                    <div>
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            size="large"
                            onClick={() => openCreateModal()}
                            className="h-11 rounded-xl border-none bg-emerald-600 px-5 font-bold shadow-sm hover:bg-emerald-700"
                        >
                            Add Staff / Cashier
                        </Button>
                    </div>
                </div>

                {/* KPI SUMMARY CARDS */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">
                                Total Accounts
                            </span>
                            <TeamOutlined className="text-base text-slate-400" />
                        </div>
                        <p className="m-0 mt-1.5 font-mono text-2xl font-black text-slate-900">
                            {counts.all}
                        </p>
                        <p className="m-0 mt-0.5 text-[11px] text-slate-400">
                            {counts.active} active • {counts.inactive} inactive
                        </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">
                                Cashiers
                            </span>
                            <UserOutlined className="text-base text-cyan-600" />
                        </div>
                        <p className="m-0 mt-1.5 font-mono text-2xl font-black text-cyan-700">
                            {counts.cashiers}
                        </p>
                        <p className="m-0 mt-0.5 text-[11px] text-slate-400">
                            POS terminal operators
                        </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">
                                Administrators
                            </span>
                            <SafetyCertificateOutlined className="text-base text-indigo-600" />
                        </div>
                        <p className="m-0 mt-1.5 font-mono text-2xl font-black text-indigo-700">
                            {counts.admins}
                        </p>
                        <p className="m-0 mt-0.5 text-[11px] text-slate-400">
                            Back-office & PIN overrides
                        </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">
                                Open Cashier Shifts
                            </span>
                            <CheckCircleFilled className="text-base text-emerald-600" />
                        </div>
                        <p className="m-0 mt-1.5 font-mono text-2xl font-black text-emerald-700">
                            {counts.open_shifts}
                        </p>
                        <p className="m-0 mt-0.5 text-[11px] text-slate-400">
                            Active cash drawers right now
                        </p>
                    </div>
                </div>

                {/* ROLE SEGMENTED TABS */}
                <div className="rounded-2xl border border-slate-200/90 bg-white p-2 shadow-xs">
                    <Segmented
                        size="large"
                        value={roleFilter}
                        onChange={handleRoleTabChange}
                        block
                        options={[
                            {
                                label: `All Staff (${counts.all})`,
                                value: 'all',
                            },
                            {
                                label: `Cashiers (${counts.cashiers})`,
                                value: 'cashier',
                            },
                            {
                                label: `Administrators (${counts.admins})`,
                                value: 'admin',
                            },
                        ]}
                    />
                </div>

                {/* SEARCH & FILTER BAR */}
                <Card
                    className="rounded-2xl border-slate-200 shadow-xs"
                    styles={{ body: { padding: '16px' } }}
                >
                    <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
                        <div className="sm:col-span-7">
                            <Input
                                placeholder="Search by staff name, email, or phone number..."
                                prefix={
                                    <SearchOutlined className="text-slate-400" />
                                }
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                onPressEnter={() => runFilter()}
                                className="rounded-xl"
                                allowClear
                            />
                        </div>

                        <div className="sm:col-span-3">
                            <Select
                                placeholder="Account Status"
                                value={
                                    statusFilter !== ''
                                        ? statusFilter
                                        : undefined
                                }
                                onChange={(val) => {
                                    const next = val || '';
                                    setStatusFilter(next);
                                    runFilter({ status: next });
                                }}
                                className="w-full"
                                allowClear
                                options={[
                                    { label: 'All Statuses', value: '' },
                                    { label: 'Active Only', value: 'active' },
                                    {
                                        label: 'Inactive Only',
                                        value: 'inactive',
                                    },
                                ]}
                            />
                        </div>

                        <div className="flex items-center gap-2 sm:col-span-2">
                            <Button
                                type="primary"
                                onClick={() => runFilter()}
                                className="flex-1 rounded-xl border-none bg-slate-800 font-bold hover:bg-slate-900"
                            >
                                Search
                            </Button>
                            <Button
                                icon={<ReloadOutlined />}
                                onClick={handleResetFilters}
                                className="rounded-xl"
                                title="Reset Filters"
                            />
                        </div>
                    </div>
                </Card>

                {/* STAFF TABLE */}
                <Card
                    className="overflow-hidden rounded-2xl border-slate-200 shadow-xs"
                    styles={{ body: { padding: 0 } }}
                >
                    <Table
                        columns={columns}
                        dataSource={staff}
                        rowKey="id"
                        pagination={{
                            pageSize: 12,
                            showTotal: (total) => `Total ${total} user(s)`,
                        }}
                        className="pharmacy-table"
                    />
                </Card>
            </div>

            {/* ================================================================= */}
            {/* CREATE / EDIT USER MODAL */}
            {/* ================================================================= */}
            <Modal
                open={isFormModalOpen}
                onCancel={() => setIsFormModalOpen(false)}
                footer={null}
                width={580}
                destroyOnHidden
                title={
                    <div className="flex items-center gap-2 border-b border-slate-100 pb-2 text-base font-bold text-slate-900">
                        <UserAddOutlined className="text-emerald-600" />
                        <span>
                            {editingMember
                                ? `Edit Account — ${editingMember.name}`
                                : 'Create New Staff / Cashier Account'}
                        </span>
                    </div>
                }
            >
                <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
                    {/* Name Fields */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                            <label className="mb-1 block text-xs font-bold text-slate-700">
                                First Name{' '}
                                <span className="text-red-500">*</span>
                            </label>
                            <Input
                                placeholder="e.g. Grace"
                                value={data.fname}
                                onChange={(e) =>
                                    setData('fname', e.target.value)
                                }
                                status={errors.fname ? 'error' : ''}
                                required
                            />
                            {errors.fname && (
                                <p className="m-0 mt-1 text-xs text-red-600">
                                    {errors.fname}
                                </p>
                            )}
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-bold text-slate-700">
                                Middle Name
                            </label>
                            <Input
                                placeholder="Optional"
                                value={data.mname}
                                onChange={(e) =>
                                    setData('mname', e.target.value)
                                }
                                status={errors.mname ? 'error' : ''}
                            />
                            {errors.mname && (
                                <p className="m-0 mt-1 text-xs text-red-600">
                                    {errors.mname}
                                </p>
                            )}
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-bold text-slate-700">
                                Last Name{' '}
                                <span className="text-red-500">*</span>
                            </label>
                            <Input
                                placeholder="e.g. Villanueva"
                                value={data.lname}
                                onChange={(e) =>
                                    setData('lname', e.target.value)
                                }
                                status={errors.lname ? 'error' : ''}
                                required
                            />
                            {errors.lname && (
                                <p className="m-0 mt-1 text-xs text-red-600">
                                    {errors.lname}
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Email & Phone */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                            <label className="mb-1 block text-xs font-bold text-slate-700">
                                Login Email{' '}
                                <span className="text-red-500">*</span>
                            </label>
                            <Input
                                type="email"
                                prefix={
                                    <MailOutlined className="text-slate-400" />
                                }
                                placeholder="cashier@pharmacy.local"
                                value={data.email}
                                onChange={(e) =>
                                    setData('email', e.target.value)
                                }
                                status={errors.email ? 'error' : ''}
                                required
                            />
                            {errors.email && (
                                <p className="m-0 mt-1 text-xs text-red-600">
                                    {errors.email}
                                </p>
                            )}
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-bold text-slate-700">
                                Mobile / Contact No.
                            </label>
                            <Input
                                prefix={
                                    <PhoneOutlined className="text-slate-400" />
                                }
                                placeholder="0917 123 4567"
                                value={data.phone}
                                onChange={(e) =>
                                    setData('phone', e.target.value)
                                }
                                status={errors.phone ? 'error' : ''}
                            />
                            {errors.phone && (
                                <p className="m-0 mt-1 text-xs text-red-600">
                                    {errors.phone}
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Role, Sex & Status */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                            <label className="mb-1 block text-xs font-bold text-slate-700">
                                System Role{' '}
                                <span className="text-red-500">*</span>
                            </label>
                            <Select
                                value={data.role}
                                onChange={(val: UserRole) =>
                                    setData('role', val)
                                }
                                disabled={editingMember?.id === currentUserId}
                                className="w-full"
                                options={[
                                    {
                                        value: 'cashier',
                                        label: 'Cashier (POS Terminal)',
                                    },
                                    {
                                        value: 'admin',
                                        label: 'Administrator (Back-Office)',
                                    },
                                ]}
                            />
                            {errors.role && (
                                <p className="m-0 mt-1 text-xs text-red-600">
                                    {errors.role}
                                </p>
                            )}
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-bold text-slate-700">
                                Sex
                            </label>
                            <Select
                                value={data.sex || undefined}
                                onChange={(val) => setData('sex', val || '')}
                                className="w-full"
                                options={[
                                    { value: 'female', label: 'Female' },
                                    { value: 'male', label: 'Male' },
                                ]}
                            />
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-bold text-slate-700">
                                Account Status
                            </label>
                            <Radio.Group
                                value={data.status}
                                onChange={(e) =>
                                    setData(
                                        'status',
                                        e.target.value as UserStatus,
                                    )
                                }
                                disabled={editingMember?.id === currentUserId}
                                className="mt-1"
                            >
                                <Radio value="active">Active</Radio>
                                <Radio value="inactive">Inactive</Radio>
                            </Radio.Group>
                        </div>
                    </div>

                    {/* PIN Field */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                        <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
                            <div className="sm:col-span-5">
                                <label className="mb-1 block text-xs font-bold text-slate-700">
                                    {data.role === 'admin'
                                        ? 'Manager Override PIN'
                                        : 'Staff Numeric PIN'}{' '}
                                    <span className="font-normal text-slate-400">
                                        (Optional)
                                    </span>
                                </label>
                                <Input
                                    placeholder="4–10 digits (e.g. 1234)"
                                    maxLength={10}
                                    value={data.pin}
                                    onChange={(e) =>
                                        setData(
                                            'pin',
                                            e.target.value.replace(/\D/g, ''),
                                        )
                                    }
                                    status={errors.pin ? 'error' : ''}
                                />
                                {errors.pin && (
                                    <p className="m-0 mt-1 text-xs text-red-600">
                                        {errors.pin}
                                    </p>
                                )}
                            </div>
                            <div className="text-[11px] leading-relaxed text-slate-500 sm:col-span-7">
                                {data.role === 'admin'
                                    ? 'Used on Cashier POS to authorize mid-shift Cash Drops, Petty Cash payouts, and Float Replenishments.'
                                    : 'Optional 4–10 digit numeric identifier for internal terminal reference.'}
                            </div>
                        </div>
                    </div>

                    {/* Password Section */}
                    <div className="rounded-xl border border-slate-200 p-3.5">
                        <p className="m-0 mb-2.5 text-xs font-bold text-slate-800">
                            {editingMember
                                ? 'Change Password (leave blank to keep current password)'
                                : 'Initial Login Password'}
                        </p>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-slate-600">
                                    {editingMember
                                        ? 'New Password'
                                        : 'Password'}{' '}
                                    {!editingMember && (
                                        <span className="text-red-500">*</span>
                                    )}
                                </label>
                                <Input.Password
                                    prefix={
                                        <LockOutlined className="text-slate-400" />
                                    }
                                    placeholder="Min. 4 characters"
                                    value={data.password}
                                    onChange={(e) =>
                                        setData('password', e.target.value)
                                    }
                                    status={errors.password ? 'error' : ''}
                                    autoComplete="new-password"
                                    required={!editingMember}
                                />
                                {errors.password && (
                                    <p className="m-0 mt-1 text-xs text-red-600">
                                        {errors.password}
                                    </p>
                                )}
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-semibold text-slate-600">
                                    Confirm Password{' '}
                                    {!editingMember && (
                                        <span className="text-red-500">*</span>
                                    )}
                                </label>
                                <Input.Password
                                    prefix={
                                        <LockOutlined className="text-slate-400" />
                                    }
                                    placeholder="Re-enter password"
                                    value={data.password_confirmation}
                                    onChange={(e) =>
                                        setData(
                                            'password_confirmation',
                                            e.target.value,
                                        )
                                    }
                                    status={
                                        errors.password_confirmation
                                            ? 'error'
                                            : ''
                                    }
                                    autoComplete="new-password"
                                    required={
                                        !editingMember ||
                                        data.password.length > 0
                                    }
                                />
                                {errors.password_confirmation && (
                                    <p className="m-0 mt-1 text-xs text-red-600">
                                        {errors.password_confirmation}
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
                        <Button
                            onClick={() => setIsFormModalOpen(false)}
                            disabled={processing}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="primary"
                            htmlType="submit"
                            loading={processing}
                            className="bg-emerald-600 font-bold hover:bg-emerald-500"
                        >
                            {editingMember ? 'Save Changes' : 'Create Account'}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* ================================================================= */}
            {/* QUICK RESET PASSWORD MODAL */}
            {/* ================================================================= */}
            <Modal
                open={Boolean(resetTarget)}
                onCancel={() => setResetTarget(null)}
                footer={null}
                width={420}
                destroyOnHidden
                title={
                    <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                        <KeyOutlined className="text-amber-600" />
                        <span>
                            Reset Password — {resetTarget?.name || 'User'}
                        </span>
                    </div>
                }
            >
                <form
                    onSubmit={handleResetPasswordSubmit}
                    className="mt-3 space-y-4"
                >
                    <p className="m-0 rounded-xl border border-amber-200/80 bg-amber-50/70 p-2.5 text-xs text-amber-900">
                        Set a new password for{' '}
                        <strong>{resetTarget?.email}</strong>. The user can
                        change it again anytime from their own account menu.
                    </p>

                    <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                            New Password <span className="text-red-500">*</span>
                        </label>
                        <Input.Password
                            prefix={<LockOutlined className="text-slate-400" />}
                            placeholder="Minimum 4 characters"
                            value={resetPwdForm.data.password}
                            onChange={(e) =>
                                resetPwdForm.setData('password', e.target.value)
                            }
                            status={resetPwdForm.errors.password ? 'error' : ''}
                            autoComplete="new-password"
                            required
                        />
                        {resetPwdForm.errors.password && (
                            <p className="m-0 mt-1 text-xs text-red-600">
                                {resetPwdForm.errors.password}
                            </p>
                        )}
                    </div>

                    <div>
                        <label className="mb-1 block text-xs font-bold text-slate-700">
                            Confirm New Password{' '}
                            <span className="text-red-500">*</span>
                        </label>
                        <Input.Password
                            prefix={<LockOutlined className="text-slate-400" />}
                            placeholder="Re-enter new password"
                            value={resetPwdForm.data.password_confirmation}
                            onChange={(e) =>
                                resetPwdForm.setData(
                                    'password_confirmation',
                                    e.target.value,
                                )
                            }
                            status={
                                resetPwdForm.errors.password_confirmation
                                    ? 'error'
                                    : ''
                            }
                            autoComplete="new-password"
                            required
                        />
                        {resetPwdForm.errors.password_confirmation && (
                            <p className="m-0 mt-1 text-xs text-red-600">
                                {resetPwdForm.errors.password_confirmation}
                            </p>
                        )}
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
                        <Button
                            onClick={() => setResetTarget(null)}
                            disabled={resetPwdForm.processing}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="primary"
                            htmlType="submit"
                            loading={resetPwdForm.processing}
                            className="bg-emerald-600 font-bold hover:bg-emerald-500"
                        >
                            Reset Password
                        </Button>
                    </div>
                </form>
            </Modal>
        </AdminLayout>
    );
}
