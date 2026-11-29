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
    Segmented,
    Radio,
    InputNumber,
    message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
    TagsOutlined,
    PlusOutlined,
    SearchOutlined,
    EditOutlined,
    DeleteOutlined,
    ReloadOutlined,
    MedicineBoxOutlined,
    ShoppingCartOutlined,
    SafetyCertificateOutlined,
    InfoCircleOutlined,
} from '@ant-design/icons';
import type { Category, ProductType } from '@/types/pharmacy';

interface CategoriesPageProps {
    categories: Category[];
    counts: {
        all: number;
        medicine: number;
        grocery: number;
        medical_supply: number;
    };
    filters: {
        search: string;
        department: string;
        status: string;
    };
}

const COLOR_OPTIONS = [
    { label: 'Emerald Green', value: 'emerald', antColor: 'green' },
    { label: 'Teal', value: 'teal', antColor: 'cyan' },
    { label: 'Sky Blue', value: 'sky', antColor: 'blue' },
    { label: 'Royal Blue', value: 'blue', antColor: 'geekblue' },
    { label: 'Indigo', value: 'indigo', antColor: 'purple' },
    { label: 'Purple', value: 'purple', antColor: 'purple' },
    { label: 'Magenta / Pink', value: 'magenta', antColor: 'magenta' },
    { label: 'Amber / Gold', value: 'amber', antColor: 'gold' },
    { label: 'Orange', value: 'orange', antColor: 'orange' },
    { label: 'Rose Red', value: 'rose', antColor: 'volcano' },
];

const getAntTagColor = (color?: string | null) => {
    const match = COLOR_OPTIONS.find((c) => c.value === color);
    return match ? match.antColor : (color || 'default');
};

export default function CategoriesIndex({ categories, counts, filters }: CategoriesPageProps) {
    const [search, setSearch] = useState(filters.search || '');
    const [departmentFilter, setDepartmentFilter] = useState(filters.department || 'all');
    const [statusFilter, setStatusFilter] = useState(filters.status || '');

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingCategory, setEditingCategory] = useState<Category | null>(null);

    const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm<{
        name: string;
        department: ProductType;
        color: string;
        description: string;
        sort_order: number;
        is_active: boolean;
    }>({
        name: '',
        department: 'medicine',
        color: 'emerald',
        description: '',
        sort_order: 1,
        is_active: true,
    });

    const runFilter = (overrides?: { search?: string; department?: string; status?: string }) => {
        const nextSearch = overrides?.search !== undefined ? overrides.search : search;
        const nextDept = overrides?.department !== undefined ? overrides.department : departmentFilter;
        const nextStatus = overrides?.status !== undefined ? overrides.status : statusFilter;

        router.get(
            '/admin/categories',
            {
                search: nextSearch || undefined,
                department: nextDept && nextDept !== 'all' ? nextDept : undefined,
                status: nextStatus || undefined,
            },
            { preserveState: true, replace: true }
        );
    };

    const handleDepartmentChange = (val: string | number) => {
        const dept = String(val);
        setDepartmentFilter(dept);
        runFilter({ department: dept });
    };

    const handleReset = () => {
        setSearch('');
        setDepartmentFilter('all');
        setStatusFilter('');
        router.get('/admin/categories', {}, { preserveState: true, replace: true });
    };

    const openCreateModal = (presetDept?: ProductType) => {
        const dept: ProductType =
            presetDept ||
            (departmentFilter !== 'all' ? (departmentFilter as ProductType) : 'medicine');

        setEditingCategory(null);
        clearErrors();
        reset();
        setData({
            name: '',
            department: dept,
            color: dept === 'medicine' ? 'emerald' : dept === 'grocery' ? 'blue' : 'purple',
            description: '',
            sort_order: categories.length + 1,
            is_active: true,
        });
        setIsModalOpen(true);
    };

    const openEditModal = (category: Category) => {
        setEditingCategory(category);
        clearErrors();
        setData({
            name: category.name,
            department: category.department,
            color: category.color || 'emerald',
            description: category.description || '',
            sort_order: category.sort_order ?? 1,
            is_active: category.is_active,
        });
        setIsModalOpen(true);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (editingCategory) {
            put(`/admin/categories/${editingCategory.id}`, {
                onSuccess: () => {
                    message.success(`Category '${data.name}' updated.`);
                    setIsModalOpen(false);
                },
            });
        } else {
            post('/admin/categories', {
                onSuccess: () => {
                    message.success(`Category '${data.name}' created.`);
                    setIsModalOpen(false);
                },
            });
        }
    };

    const handleToggleStatus = (category: Category) => {
        router.patch(
            `/admin/categories/${category.id}/toggle`,
            {},
            {
                preserveScroll: true,
                onSuccess: () => {
                    message.success(`Status for '${category.name}' updated.`);
                },
            }
        );
    };

    const handleDelete = (category: Category) => {
        if ((category.products_count ?? 0) > 0) {
            message.warning(
                `Cannot delete '${category.name}' while ${category.products_count} product(s) use it.`
            );
            return;
        }

        router.delete(`/admin/categories/${category.id}`, {
            preserveScroll: true,
            onSuccess: (page: any) => {
                if (page?.props?.flash?.error) {
                    message.error(page.props.flash.error);
                } else {
                    message.success(`Category '${category.name}' deleted.`);
                }
            },
        });
    };

    const applyPreset = (name: string, department: ProductType, color: string, description: string) => {
        setData((prev) => ({
            ...prev,
            name,
            department,
            color,
            description,
        }));
    };

    const columns: ColumnsType<Category> = [
        {
            title: 'Category Name',
            dataIndex: 'name',
            key: 'name',
            render: (text: string, record: Category) => (
                <div className="flex items-start gap-3">
                    <div
                        className={`h-9 w-9 rounded-xl flex items-center justify-center font-bold shrink-0 mt-0.5 ${
                            record.department === 'medicine'
                                ? 'bg-emerald-50 text-emerald-600'
                                : record.department === 'grocery'
                                ? 'bg-sky-50 text-sky-600'
                                : 'bg-purple-50 text-purple-600'
                        }`}
                    >
                        {record.department === 'medicine' ? (
                            <MedicineBoxOutlined />
                        ) : record.department === 'grocery' ? (
                            <ShoppingCartOutlined />
                        ) : (
                            <SafetyCertificateOutlined />
                        )}
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="font-extrabold text-slate-900 text-sm">{text}</span>
                            <Tag color={getAntTagColor(record.color)} className="text-[11px] font-semibold m-0">
                                {text}
                            </Tag>
                        </div>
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
            title: 'Department',
            dataIndex: 'department',
            key: 'department',
            render: (dept: ProductType) => {
                if (dept === 'medicine') {
                    return (
                        <Tag color="green" className="font-bold text-xs px-2 py-0.5">
                            💊 Medicine
                        </Tag>
                    );
                }
                if (dept === 'grocery') {
                    return (
                        <Tag color="cyan" className="font-bold text-xs px-2 py-0.5">
                            🛒 Grocery / Care
                        </Tag>
                    );
                }
                return (
                    <Tag color="purple" className="font-bold text-xs px-2 py-0.5">
                        🩹 Medical Supply
                    </Tag>
                );
            },
        },
        {
            title: 'Assigned Items',
            dataIndex: 'products_count',
            key: 'products_count',
            render: (count: number = 0, record: Category) => (
                <Link
                    href={`/admin/products?category=${encodeURIComponent(record.name)}`}
                    className="inline-flex items-center gap-1.5 font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 transition-colors"
                >
                    <span>{count}</span>
                    <span className="font-sans font-medium text-slate-500">
                        {count === 1 ? 'product' : 'products'}
                    </span>
                </Link>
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
            title: 'POS & Catalog Status',
            dataIndex: 'is_active',
            key: 'is_active',
            render: (isActive: boolean, record: Category) => (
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
            render: (_: any, record: Category) => {
                const inUse = (record.products_count ?? 0) > 0;

                return (
                    <Space size="small">
                        <Tooltip title="Edit Category">
                            <Button
                                type="text"
                                icon={<EditOutlined className="text-slate-600 hover:text-emerald-600" />}
                                onClick={() => openEditModal(record)}
                            />
                        </Tooltip>

                        {inUse ? (
                            <Tooltip
                                title={`Assigned to ${record.products_count} product(s). Reassign them first or toggle status to Hidden.`}
                            >
                                <Button type="text" danger disabled icon={<DeleteOutlined />} />
                            </Tooltip>
                        ) : (
                            <Popconfirm
                                title="Delete Category?"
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
        <AdminLayout
            breadcrumbs={[
                {
                    title: 'Product Categories',
                    href: '/admin/categories',
                },
            ]}
        >
            <Head title="Product Category Management - SAM PHARMA" />

            <div className="space-y-5">
                {/* PAGE HEADER */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
                    <div>
                        <div className="flex items-center gap-2 mb-1">
                            <Tag color="teal" className="font-bold text-[10px] uppercase m-0">
                                Catalog & POS Taxonomy
                            </Tag>
                            <span className="text-xs text-slate-400 font-semibold">
                                Medicines, Groceries & Supplies
                            </span>
                        </div>
                        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 m-0">
                            Product Categories
                        </h1>
                        <p className="text-slate-500 text-xs sm:text-sm mt-0.5 m-0">
                            Organize therapeutic classes, personal care aisles, and medical supply groups used across the Product Masterlist and Cashier POS filters.
                        </p>
                    </div>

                    <div>
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            size="large"
                            onClick={() => openCreateModal()}
                            className="bg-emerald-600 hover:bg-emerald-700 font-bold border-none rounded-xl h-11 px-5 shadow-sm"
                        >
                            Add Category
                        </Button>
                    </div>
                </div>

                {/* DEPARTMENT SEGMENTED TABS */}
                <div className="bg-white p-2 rounded-2xl border border-slate-200/90 shadow-xs">
                    <Segmented
                        size="large"
                        value={departmentFilter}
                        onChange={handleDepartmentChange}
                        block
                        options={[
                            { label: `All Categories (${counts.all})`, value: 'all' },
                            { label: `💊 Medicines (${counts.medicine})`, value: 'medicine' },
                            { label: `🛒 Groceries & Care (${counts.grocery})`, value: 'grocery' },
                            { label: `🩹 Medical Supplies (${counts.medical_supply})`, value: 'medical_supply' },
                        ]}
                    />
                </div>

                {/* SEARCH & FILTER BAR */}
                <Card className="rounded-2xl border-slate-200 shadow-xs" styles={{ body: { padding: '16px' } }}>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-7">
                            <Input
                                placeholder="Search category name or description..."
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

                {/* CATEGORIES TABLE */}
                <Card className="rounded-2xl border-slate-200 shadow-xs overflow-hidden" styles={{ body: { padding: 0 } }}>
                    <Table
                        columns={columns}
                        dataSource={categories}
                        rowKey="id"
                        pagination={{
                            pageSize: 12,
                            showTotal: (total) => `Total ${total} categories`,
                        }}
                        className="pharmacy-table"
                    />
                </Card>
            </div>

            {/* CREATE / EDIT MODAL */}
            <Modal
                title={
                    <div className="flex items-center gap-2 text-slate-900 font-bold text-base pb-2 border-b border-slate-100">
                        <TagsOutlined className="text-emerald-600" />
                        <span>{editingCategory ? `Edit Category — ${editingCategory.name}` : 'Create New Product Category'}</span>
                    </div>
                }
                open={isModalOpen}
                onCancel={() => setIsModalOpen(false)}
                footer={null}
                width={560}
                className="rounded-2xl"
                destroyOnClose
            >
                {!editingCategory && (
                    <div className="my-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-2">
                            <InfoCircleOutlined className="text-emerald-600" />
                            <span>Quick Pharmacy & Retail Presets:</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            <Button
                                size="small"
                                onClick={() => applyPreset('Vitamins & Supplements', 'medicine', 'amber', 'Multivitamins, Vitamin C, Zinc, and daily supplements.')}
                                className="text-xs rounded-lg"
                            >
                                + Vitamins
                            </Button>
                            <Button
                                size="small"
                                onClick={() => applyPreset('Cough & Cold', 'medicine', 'sky', 'Mucolytics, decongestants, and throat lozenges.')}
                                className="text-xs rounded-lg"
                            >
                                + Cough & Cold
                            </Button>
                            <Button
                                size="small"
                                onClick={() => applyPreset('Gastrointestinal', 'medicine', 'teal', 'Antacids, anti-diarrheals, and oral rehydration salts.')}
                                className="text-xs rounded-lg"
                            >
                                + Gastrointestinal
                            </Button>
                            <Button
                                size="small"
                                onClick={() => applyPreset('Personal Care & Skin', 'grocery', 'blue', 'Lotions, deodorants, and skin care products.')}
                                className="text-xs rounded-lg"
                            >
                                + Personal Care
                            </Button>
                            <Button
                                size="small"
                                onClick={() => applyPreset('First Aid & Wound Care', 'medical_supply', 'purple', 'Bandages, gauze, cotton, and antiseptics.')}
                                className="text-xs rounded-lg"
                            >
                                + First Aid
                            </Button>
                        </div>
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4 pt-2">
                    {/* DEPARTMENT */}
                    <div className="p-3 bg-slate-100 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-700 uppercase">Department *:</span>
                        <Radio.Group
                            value={data.department}
                            onChange={(e) => setData('department', e.target.value as ProductType)}
                        >
                            <Radio.Button value="medicine" className="font-semibold">💊 Medicine</Radio.Button>
                            <Radio.Button value="grocery" className="font-semibold">🛒 Grocery</Radio.Button>
                            <Radio.Button value="medical_supply" className="font-semibold">🩹 Supply</Radio.Button>
                        </Radio.Group>
                    </div>

                    {/* CATEGORY NAME */}
                    <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1">
                            Category Name *
                        </label>
                        <Input
                            size="large"
                            placeholder="e.g. Analgesic / Antipyretic, Vitamins & Supplements, Beverages"
                            value={data.name}
                            onChange={(e) => setData('name', e.target.value)}
                            status={errors.name ? 'error' : ''}
                            className="rounded-xl"
                            required
                        />
                        {errors.name && (
                            <span className="text-xs text-red-600 mt-1 block">{errors.name}</span>
                        )}
                    </div>

                    {/* BADGE COLOR & SORT ORDER */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-slate-700 block mb-1">
                                Badge Color
                            </label>
                            <Select
                                size="large"
                                value={data.color}
                                onChange={(val) => setData('color', val)}
                                className="w-full"
                                options={COLOR_OPTIONS.map((c) => ({
                                    label: (
                                        <span className="flex items-center gap-2">
                                            <Tag color={c.antColor} className="m-0 text-[11px]">
                                                Sample
                                            </Tag>
                                            <span>{c.label}</span>
                                        </span>
                                    ),
                                    value: c.value,
                                }))}
                            />
                        </div>

                        <div>
                            <label className="text-xs font-bold text-slate-700 block mb-1">
                                Display Order (POS & Lists)
                            </label>
                            <InputNumber
                                size="large"
                                min={0}
                                value={data.sort_order}
                                onChange={(val) => setData('sort_order', Number(val) || 0)}
                                style={{ width: '100%' }}
                                className="w-full rounded-xl"
                            />
                        </div>
                    </div>

                    {/* DESCRIPTION */}
                    <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1">
                            Description / Notes (Optional)
                        </label>
                        <Input.TextArea
                            rows={2}
                            placeholder="Brief note about what items belong in this category..."
                            value={data.description}
                            onChange={(e) => setData('description', e.target.value)}
                            className="rounded-xl"
                        />
                    </div>

                    {/* STATUS SWITCH */}
                    <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <div>
                            <span className="font-bold text-xs text-slate-800 block">
                                Show in POS & Product Selector
                            </span>
                            <span className="text-[11px] text-slate-500 block">
                                Hidden categories won't appear as POS filter pills or in new product forms.
                            </span>
                        </div>
                        <Switch
                            checked={data.is_active}
                            onChange={(val) => setData('is_active', val)}
                            className={data.is_active ? 'bg-emerald-600' : 'bg-slate-300'}
                        />
                    </div>

                    {/* MODAL FOOTER */}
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
                            {editingCategory ? 'Update Category' : 'Save Category'}
                        </Button>
                    </div>
                </form>
            </Modal>
        </AdminLayout>
    );
}
