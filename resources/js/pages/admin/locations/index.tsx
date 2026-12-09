import React, { useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import AdminLayout from '@/layouts/admin-layout';
import {
    Table,
    Button,
    Input,
    Select,
    Tag,
    Modal,
    Space,
    Popconfirm,
    Switch,
    Card,
    Tooltip,
    InputNumber,
    message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
    EnvironmentOutlined,
    PlusOutlined,
    SearchOutlined,
    EditOutlined,
    DeleteOutlined,
    ReloadOutlined,
    InfoCircleOutlined,
} from '@ant-design/icons';
import type { Location } from '@/types/pharmacy';

interface LocationsPageProps {
    locations: Location[];
    counts: {
        all: number;
        active: number;
        unassigned_products: number;
    };
    filters: {
        search: string;
        status: string;
    };
}

const PRESETS: { name: string; description: string }[] = [
    { name: 'Shelf A-1', description: 'Front counter shelf, top row.' },
    { name: 'Rx Cabinet', description: 'Behind counter — prescription medicines.' },
    { name: 'Refrigerator', description: 'Cold storage (2–8°C): insulin, vaccines, suppositories.' },
    { name: 'Display Rack', description: 'Customer self-service display rack.' },
    { name: 'Stock Room', description: 'Back room overflow stock.' },
];

export default function LocationsIndex({ locations, counts, filters }: LocationsPageProps) {
    const [search, setSearch] = useState(filters.search || '');
    const [statusFilter, setStatusFilter] = useState(filters.status || '');

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingLocation, setEditingLocation] = useState<Location | null>(null);

    const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm<{
        name: string;
        description: string;
        sort_order: number;
        is_active: boolean;
    }>({
        name: '',
        description: '',
        sort_order: 1,
        is_active: true,
    });

    const runFilter = (overrides?: { search?: string; status?: string }) => {
        const nextSearch = overrides?.search !== undefined ? overrides.search : search;
        const nextStatus = overrides?.status !== undefined ? overrides.status : statusFilter;

        router.get(
            '/admin/locations',
            {
                search: nextSearch || undefined,
                status: nextStatus || undefined,
            },
            { preserveState: true, replace: true },
        );
    };

    const handleReset = () => {
        setSearch('');
        setStatusFilter('');
        router.get('/admin/locations', {}, { preserveState: true, replace: true });
    };

    const openCreateModal = () => {
        setEditingLocation(null);
        clearErrors();
        reset();
        setData({
            name: '',
            description: '',
            sort_order: locations.length + 1,
            is_active: true,
        });
        setIsModalOpen(true);
    };

    const openEditModal = (location: Location) => {
        setEditingLocation(location);
        clearErrors();
        setData({
            name: location.name,
            description: location.description || '',
            sort_order: location.sort_order ?? 1,
            is_active: location.is_active,
        });
        setIsModalOpen(true);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (editingLocation) {
            put(`/admin/locations/${editingLocation.id}`, {
                onSuccess: () => {
                    message.success(`Location '${data.name}' updated.`);
                    setIsModalOpen(false);
                },
            });
        } else {
            post('/admin/locations', {
                onSuccess: () => {
                    message.success(`Location '${data.name}' created.`);
                    setIsModalOpen(false);
                },
            });
        }
    };

    const handleToggleStatus = (location: Location) => {
        router.patch(
            `/admin/locations/${location.id}/toggle`,
            {},
            {
                preserveScroll: true,
                onSuccess: () => message.success(`Status for '${location.name}' updated.`),
            },
        );
    };

    const handleDelete = (location: Location) => {
        router.delete(`/admin/locations/${location.id}`, {
            preserveScroll: true,
            onSuccess: (page: any) => {
                if (page?.props?.flash?.error) {
                    message.error(page.props.flash.error);
                } else {
                    message.success(`Location '${location.name}' deleted.`);
                }
            },
        });
    };

    const columns: ColumnsType<Location> = [
        {
            title: 'Location',
            dataIndex: 'name',
            key: 'name',
            render: (text: string, record: Location) => (
                <div className="flex items-start gap-3">
                    <div className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 bg-indigo-50 text-indigo-600">
                        <EnvironmentOutlined />
                    </div>
                    <div>
                        <span className="font-extrabold text-slate-900 text-sm">{text}</span>
                        {record.description && (
                            <span className="text-xs text-slate-500 block mt-0.5 max-w-md">
                                {record.description}
                            </span>
                        )}
                    </div>
                </div>
            ),
        },
        {
            title: 'Assigned Items',
            dataIndex: 'products_count',
            key: 'products_count',
            render: (count: number = 0) => (
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                    <span>{count}</span>
                    <span className="font-sans font-medium text-slate-500">
                        {count === 1 ? 'product' : 'products'}
                    </span>
                </span>
            ),
        },
        {
            title: 'Sort Order',
            dataIndex: 'sort_order',
            key: 'sort_order',
            width: 110,
            render: (order: number) => (
                <span className="font-mono text-xs font-semibold text-slate-600">#{order}</span>
            ),
        },
        {
            title: 'Status',
            dataIndex: 'is_active',
            key: 'is_active',
            render: (isActive: boolean, record: Location) => (
                <div className="flex items-center gap-2">
                    <Switch
                        size="small"
                        checked={isActive}
                        onChange={() => handleToggleStatus(record)}
                        className={isActive ? 'bg-emerald-600' : 'bg-slate-300'}
                    />
                    <span className={`text-xs font-semibold ${isActive ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {isActive ? 'Active' : 'Hidden'}
                    </span>
                </div>
            ),
        },
        {
            title: 'Actions',
            key: 'actions',
            align: 'right',
            render: (_: unknown, record: Location) => {
                const inUse = (record.products_count ?? 0) > 0;

                return (
                    <Space size="small">
                        <Tooltip title="Edit Location">
                            <Button
                                type="text"
                                icon={<EditOutlined className="text-slate-600 hover:text-emerald-600" />}
                                onClick={() => openEditModal(record)}
                            />
                        </Tooltip>

                        {inUse ? (
                            <Tooltip
                                title={`Assigned to ${record.products_count} product(s). Move them to another location first, or set this location to Hidden.`}
                            >
                                <Button type="text" danger disabled icon={<DeleteOutlined />} />
                            </Tooltip>
                        ) : (
                            <Popconfirm
                                title="Delete Location?"
                                description={`Are you sure you want to delete '${record.name}'?`}
                                onConfirm={() => handleDelete(record)}
                                okText="Yes, Delete"
                                cancelText="Cancel"
                                okButtonProps={{ danger: true }}
                            >
                                <Tooltip title="Delete">
                                    <Button type="text" danger icon={<DeleteOutlined />} />
                                </Tooltip>
                            </Popconfirm>
                        )}
                    </Space>
                );
            },
        },
    ];

    return (
        <AdminLayout breadcrumbs={[{ title: 'Shelf Locations', href: '/admin/locations' }]}>
            <Head title="Shelf Locations" />

            <div className="space-y-5">
                {/* PAGE HEADER */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
                    <div>
                        <div className="flex items-center gap-2 mb-1">
                            <Tag color="geekblue" className="font-bold text-[10px] uppercase m-0">
                                Store Layout
                            </Tag>
                            <span className="text-xs text-slate-400 font-semibold">
                                Shelves, Cabinets & Cold Storage
                            </span>
                        </div>
                        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 m-0">
                            Shelf Locations
                        </h1>
                        <p className="text-slate-500 text-xs sm:text-sm mt-0.5 m-0">
                            Define where items are kept. The location appears on the cashier POS search results so staff can find each item quickly.
                        </p>
                    </div>

                    <div>
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            size="large"
                            onClick={openCreateModal}
                            className="bg-emerald-600 hover:bg-emerald-700 font-bold border-none rounded-xl h-11 px-5 shadow-sm"
                        >
                            Add Location
                        </Button>
                    </div>
                </div>

                {/* SUMMARY */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
                        <p className="m-0 text-[11px] font-bold uppercase text-slate-500">Total Locations</p>
                        <p className="m-0 text-2xl font-extrabold text-slate-900 font-mono">{counts.all}</p>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
                        <p className="m-0 text-[11px] font-bold uppercase text-slate-500">Active</p>
                        <p className="m-0 text-2xl font-extrabold text-emerald-700 font-mono">{counts.active}</p>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
                        <p className="m-0 text-[11px] font-bold uppercase text-slate-500">Products Without Location</p>
                        <div className="flex items-baseline justify-between gap-2">
                            <p
                                className={`m-0 text-2xl font-extrabold font-mono ${
                                    counts.unassigned_products > 0 ? 'text-amber-600' : 'text-slate-900'
                                }`}
                            >
                                {counts.unassigned_products}
                            </p>
                            {counts.unassigned_products > 0 && (
                                <Link
                                    href="/admin/products"
                                    className="text-[11px] font-bold text-emerald-600 hover:text-emerald-700"
                                >
                                    Assign in Products →
                                </Link>
                            )}
                        </div>
                    </div>
                </div>

                {/* SEARCH & FILTER BAR */}
                <Card className="rounded-2xl border-slate-200 shadow-xs" styles={{ body: { padding: '16px' } }}>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-7">
                            <Input
                                placeholder="Search location name or description..."
                                prefix={<SearchOutlined className="text-slate-400" />}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                onPressEnter={() => runFilter()}
                                className="rounded-xl"
                                allowClear
                            />
                        </div>

                        <div className="sm:col-span-3">
                            <Select
                                placeholder="Status"
                                value={statusFilter !== '' ? statusFilter : undefined}
                                onChange={(val) => setStatusFilter(val || '')}
                                className="w-full"
                                allowClear
                                options={[
                                    { label: 'All Statuses', value: '' },
                                    { label: 'Active Only', value: 'active' },
                                    { label: 'Hidden Only', value: 'inactive' },
                                ]}
                            />
                        </div>

                        <div className="sm:col-span-2 flex items-center gap-2">
                            <Button
                                type="primary"
                                onClick={() => runFilter()}
                                className="bg-slate-800 hover:bg-slate-900 border-none font-bold rounded-xl flex-1"
                            >
                                Filter
                            </Button>
                            <Button
                                icon={<ReloadOutlined />}
                                onClick={handleReset}
                                className="rounded-xl"
                                title="Reset Filters"
                            />
                        </div>
                    </div>
                </Card>

                {/* LOCATIONS TABLE */}
                <Card className="rounded-2xl border-slate-200 shadow-xs overflow-hidden" styles={{ body: { padding: 0 } }}>
                    <Table
                        columns={columns}
                        dataSource={locations}
                        rowKey="id"
                        pagination={{
                            pageSize: 15,
                            showTotal: (total) => `Total ${total} locations`,
                        }}
                        className="pharmacy-table"
                    />
                </Card>
            </div>

            {/* CREATE / EDIT MODAL */}
            <Modal
                title={
                    <div className="flex items-center gap-2 text-slate-900 font-bold text-base pb-2 border-b border-slate-100">
                        <EnvironmentOutlined className="text-emerald-600" />
                        <span>{editingLocation ? `Edit Location — ${editingLocation.name}` : 'Add Shelf Location'}</span>
                    </div>
                }
                open={isModalOpen}
                onCancel={() => setIsModalOpen(false)}
                footer={null}
                width={520}
                className="rounded-2xl"
                destroyOnHidden
            >
                {!editingLocation && (
                    <div className="my-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-2">
                            <InfoCircleOutlined className="text-emerald-600" />
                            <span>Quick Presets:</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {PRESETS.map((p) => (
                                <Button
                                    key={p.name}
                                    size="small"
                                    onClick={() => setData((prev) => ({ ...prev, name: p.name, description: p.description }))}
                                    className="text-xs rounded-lg"
                                >
                                    + {p.name}
                                </Button>
                            ))}
                        </div>
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4 pt-2">
                    <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1">Location Name *</label>
                        <Input
                            size="large"
                            placeholder="e.g. Shelf A-3, Rx Cabinet 2, Refrigerator"
                            value={data.name}
                            onChange={(e) => setData('name', e.target.value)}
                            status={errors.name ? 'error' : ''}
                            className="rounded-xl"
                            maxLength={100}
                            required
                            autoFocus
                        />
                        {errors.name && <span className="text-xs text-red-600 mt-1 block">{errors.name}</span>}
                    </div>

                    <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1">
                            Description / Directions (Optional)
                        </label>
                        <Input.TextArea
                            rows={2}
                            placeholder="e.g. Left wall, 2nd rack from the counter"
                            value={data.description}
                            onChange={(e) => setData('description', e.target.value)}
                            maxLength={500}
                            className="rounded-xl"
                        />
                    </div>

                    <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1">Display Order</label>
                        <InputNumber
                            size="large"
                            min={0}
                            value={data.sort_order}
                            onChange={(val) => setData('sort_order', Number(val) || 0)}
                            style={{ width: '100%' }}
                            className="w-full rounded-xl"
                        />
                    </div>

                    <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <div>
                            <span className="font-bold text-xs text-slate-800 block">Available for new products</span>
                            <span className="text-[11px] text-slate-500 block">
                                Hidden locations can't be picked for products, but items already assigned keep showing it on the POS.
                            </span>
                        </div>
                        <Switch
                            checked={data.is_active}
                            onChange={(val) => setData('is_active', val)}
                            className={data.is_active ? 'bg-emerald-600' : 'bg-slate-300'}
                        />
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                        <Button size="large" onClick={() => setIsModalOpen(false)} className="rounded-xl">
                            Cancel
                        </Button>
                        <Button
                            type="primary"
                            htmlType="submit"
                            size="large"
                            loading={processing}
                            className="bg-emerald-600 hover:bg-emerald-700 border-none font-bold rounded-xl px-6 shadow-sm"
                        >
                            {editingLocation ? 'Update Location' : 'Save Location'}
                        </Button>
                    </div>
                </form>
            </Modal>
        </AdminLayout>
    );
}
