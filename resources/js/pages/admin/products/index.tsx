import React, { useCallback, useEffect, useRef, useState } from 'react';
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
    message,
    Radio,
    InputNumber,
    Segmented,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
    MedicineBoxOutlined,
    PlusOutlined,
    SearchOutlined,
    EditOutlined,
    DeleteOutlined,
    ReloadOutlined,
    BarcodeOutlined,
    FileProtectOutlined,
    ShoppingCartOutlined,
    SkinOutlined,
    SafetyCertificateOutlined,
    IdcardOutlined,
    EnvironmentOutlined,
} from '@ant-design/icons';
import type { Category, Location, Product, ProductType, UnitOfMeasure } from '@/types/pharmacy';
import { AdjustBatchModal, ReceiveBatchModal, StockInOutModal } from '@/components/product-stock-modals';

interface ProductsPageProps {
    categories: string[];
    managedCategories?: Category[];
    locations?: Pick<Location, 'id' | 'name' | 'is_active'>[];
    unitsOfMeasure: UnitOfMeasure[];
    filters: {
        search: string;
        product_type: string;
        classification: string;
        category: string;
        vat_status: string;
        status: string;
    };
}

type TypeCounts = { all: number; medicine: number; grocery: number; medical_supply: number };

interface ProductListResponse {
    data: Product[];
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
    type_counts: TypeCounts;
    message?: string;
}

type ListFilters = {
    search: string;
    product_type: string;
    classification: string;
    category: string;
    vat_status: string;
    status: string;
};

const DEFAULT_PAGE_SIZE = 20;

export default function ProductsIndex({
    categories,
    managedCategories = [],
    locations = [],
    unitsOfMeasure,
    filters,
}: ProductsPageProps) {
    const [search, setSearch] = useState(filters.search || '');
    const [typeFilter, setTypeFilter] = useState(filters.product_type || 'all');
    const [classificationFilter, setClassificationFilter] = useState(filters.classification || '');
    const [categoryFilter, setCategoryFilter] = useState(filters.category || '');
    const [vatFilter, setVatFilter] = useState(filters.vat_status || '');
    const [statusFilter, setStatusFilter] = useState(filters.status || '');

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState<Product | null>(null);

    // Quick stock actions (no need to visit Batches & Expiry / Stock In-Out pages)
    const [receiveBatchProduct, setReceiveBatchProduct] = useState<Product | null>(null);
    const [adjustBatchProduct, setAdjustBatchProduct] = useState<Product | null>(null);
    const [stockModal, setStockModal] = useState<{
        product: Product;
        mode: 'purchase_receiving' | 'physical_count';
    } | null>(null);

    // Default base UOM
    const defaultBaseUom = unitsOfMeasure.find((u) => u.short_code === 'pc') || unitsOfMeasure[0];

    const nowDate = new Date();
    const dateStamp = `${nowDate.getFullYear()}${String(nowDate.getMonth() + 1).padStart(2, '0')}${String(nowDate.getDate()).padStart(2, '0')}`;
    const defaultInitialBatch = `INIT-${dateStamp}`;
    const tomorrowObj = new Date(nowDate.getTime() + 86400000);
    const minExpiryDate = `${tomorrowObj.getFullYear()}-${String(tomorrowObj.getMonth() + 1).padStart(2, '0')}-${String(tomorrowObj.getDate()).padStart(2, '0')}`;

    const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm<{
        product_type: ProductType;
        brand_name: string;
        generic_name: string;
        dosage_strength: string;
        dosage_form: string;
        category_id: number | null;
        category: string;
        location_id: number | null;
        sku: string;
        barcode: string;
        classification: 'otc' | 'prescription' | 'dangerous_drug' | 'general';
        requires_prescription: boolean;
        is_vatable: boolean;
        sc_pwd_discountable: boolean;
        track_batch_expiry: boolean;
        reorder_level: number;
        storage_conditions: string;
        description: string;
        is_active: boolean;
        initial_stock: number;
        initial_batch_number: string;
        initial_expiry_date: string;
        initial_supplier_name: string;
        units: {
            unit_of_measure_id: number;
            conversion_factor: number;
            price: number;
            cost: number;
            is_base_unit: boolean;
        }[];
    }>({
        product_type: 'medicine',
        brand_name: '',
        generic_name: '',
        dosage_strength: '500mg',
        dosage_form: 'Tablet',
        category_id: null,
        category: '',
        location_id: null,
        sku: '',
        barcode: '',
        classification: 'otc',
        requires_prescription: false,
        is_vatable: true,
        sc_pwd_discountable: true,
        track_batch_expiry: true,
        reorder_level: 20,
        storage_conditions: 'Store below 30°C',
        description: '',
        is_active: true,
        initial_stock: 0,
        initial_batch_number: defaultInitialBatch,
        initial_expiry_date: '',
        initial_supplier_name: '',
        units: [
            {
                unit_of_measure_id: defaultBaseUom ? defaultBaseUom.id : 1,
                conversion_factor: 1,
                price: 10.0,
                cost: 6.0,
                is_base_unit: true,
            },
        ],
    });

    const selectedBaseUnitRow = data.units.find((u) => u.is_base_unit) || data.units[0];
    const selectedBaseUom = unitsOfMeasure.find((u) => u.id === selectedBaseUnitRow?.unit_of_measure_id);
    const baseUnitLabel = selectedBaseUom
        ? `${selectedBaseUom.name} (${selectedBaseUom.short_code})`
        : 'Base Unit (pcs)';
    const baseUnitShortCode = selectedBaseUom?.short_code || 'pcs';

    // ---------------------------------------------------------------------
    // Async, server-paginated product list
    // ---------------------------------------------------------------------
    const [rows, setRows] = useState<Product[]>([]);
    const [loading, setLoading] = useState(false);
    const [pagination, setPagination] = useState({ current: 1, pageSize: DEFAULT_PAGE_SIZE, total: 0 });
    const [typeCounts, setTypeCounts] = useState<TypeCounts>({ all: 0, medicine: 0, grocery: 0, medical_supply: 0 });
    const abortRef = useRef<AbortController | null>(null);
    // Last filters/page used, so refreshes after edits reload the same view.
    const lastQueryRef = useRef<{ filters: ListFilters; page: number; pageSize: number } | null>(null);

    const currentFilters = (overrides: Partial<ListFilters> = {}): ListFilters => ({
        search,
        product_type: typeFilter !== 'all' ? typeFilter : '',
        classification: classificationFilter,
        category: categoryFilter,
        vat_status: vatFilter,
        status: statusFilter,
        ...overrides,
    });

    const fetchProducts = useCallback(async (listFilters: ListFilters, page = 1, pageSize = DEFAULT_PAGE_SIZE) => {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        lastQueryRef.current = { filters: listFilters, page, pageSize };

        const params = new URLSearchParams();
        Object.entries(listFilters).forEach(([key, value]) => {
            if (value) params.set(key, value);
        });

        // Keep the address bar in sync so a page refresh restores the same filters.
        const pageQuery = params.toString();
        window.history.replaceState(window.history.state, '', `/admin/products${pageQuery ? `?${pageQuery}` : ''}`);

        params.set('page', String(page));
        params.set('per_page', String(pageSize));

        setLoading(true);
        try {
            const response = await fetch(`/admin/products/list?${params.toString()}`, {
                credentials: 'same-origin',
                headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
                signal: controller.signal,
            });
            const json: ProductListResponse = await response.json();
            if (!response.ok) {
                throw new Error(json.message || 'Failed to load products.');
            }

            // A filter that shrinks the list can leave us past the last page.
            if (json.data.length === 0 && json.total > 0 && page > json.last_page) {
                void fetchProducts(listFilters, json.last_page, pageSize);
                return;
            }

            setRows(json.data);
            setTypeCounts(json.type_counts);
            setPagination({ current: json.current_page, pageSize: json.per_page, total: json.total });
        } catch (err: unknown) {
            if (err instanceof DOMException && err.name === 'AbortError') return;
            message.error(err instanceof Error ? err.message : 'Failed to load products.');
        } finally {
            if (abortRef.current === controller) setLoading(false);
        }
    }, []);

    /** Reload the current page with the same filters (after create/edit/delete/stock changes). */
    const refreshProducts = useCallback(() => {
        const last = lastQueryRef.current;
        if (last) void fetchProducts(last.filters, last.page, last.pageSize);
    }, [fetchProducts]);

    // Initial load (filters come from the URL via the server).
    useEffect(() => {
        void fetchProducts(currentFilters(), 1, DEFAULT_PAGE_SIZE);
        return () => abortRef.current?.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleSearch = (newType?: string) => {
        const activeType = newType !== undefined ? newType : typeFilter;
        void fetchProducts(
            currentFilters({ product_type: activeType !== 'all' ? activeType : '' }),
            1,
            pagination.pageSize
        );
    };

    // Live search: run the query shortly after the user stops typing.
    const isFirstSearchRender = useRef(true);
    useEffect(() => {
        if (isFirstSearchRender.current) {
            isFirstSearchRender.current = false;
            return;
        }
        const timer = setTimeout(() => handleSearch(), 400);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    const handleTypeChange = (value: string | number) => {
        const val = String(value);
        setTypeFilter(val);
        handleSearch(val);
    };

    const handleReset = () => {
        setSearch('');
        setTypeFilter('all');
        setClassificationFilter('');
        setCategoryFilter('');
        setVatFilter('');
        setStatusFilter('');
        void fetchProducts(
            { search: '', product_type: '', classification: '', category: '', vat_status: '', status: '' },
            1,
            pagination.pageSize
        );
    };

    const openCreateModal = (presetType: ProductType = 'medicine') => {
        setEditingProduct(null);
        clearErrors();
        reset();

        const initialUomId = defaultBaseUom ? defaultBaseUom.id : unitsOfMeasure[0]?.id || 1;
        const isMed = presetType === 'medicine';
        const isGrocery = presetType === 'grocery';
        const defaultDeptCategory = managedCategories.find(
            (c) => c.is_active && c.department === presetType
        );

        setData({
            product_type: presetType,
            brand_name: '',
            generic_name: isMed ? '' : '',
            dosage_strength: isMed ? '500mg' : isGrocery ? '500ml' : '',
            dosage_form: isMed ? 'Tablet' : isGrocery ? 'Bottle' : 'Pack',
            category_id: defaultDeptCategory ? defaultDeptCategory.id : null,
            category: defaultDeptCategory ? defaultDeptCategory.name : '',
            location_id: null,
            sku: (isMed ? 'MED-' : isGrocery ? 'GRO-' : 'SUP-') + Math.floor(1000 + Math.random() * 9000),
            barcode: '',
            classification: isMed ? 'otc' : 'general',
            requires_prescription: false,
            is_vatable: true,
            sc_pwd_discountable: isMed || presetType === 'medical_supply',
            track_batch_expiry: isMed,
            reorder_level: 20,
            storage_conditions: 'Store below 30°C',
            description: '',
            is_active: true,
            initial_stock: 0,
            initial_batch_number: defaultInitialBatch,
            initial_expiry_date: '',
            initial_supplier_name: '',
            units: [
                {
                    unit_of_measure_id: initialUomId,
                    conversion_factor: 1,
                    price: 15.0,
                    cost: 10.0,
                    is_base_unit: true,
                },
            ],
        });
        setIsModalOpen(true);
    };

    const openEditModal = (product: Product) => {
        setEditingProduct(product);
        clearErrors();

        const formattedUnits = product.units && product.units.length > 0
            ? product.units.map((u) => ({
                  unit_of_measure_id: u.unit_of_measure_id,
                  conversion_factor: u.conversion_factor,
                  price: Number(u.price),
                  cost: u.cost ? Number(u.cost) : 0,
                  is_base_unit: Boolean(u.is_base_unit),
              }))
            : [
                  {
                      unit_of_measure_id: defaultBaseUom ? defaultBaseUom.id : 1,
                      conversion_factor: 1,
                      price: 10.0,
                      cost: 6.0,
                      is_base_unit: true,
                  },
              ];

        const matchedCat =
            managedCategories.find((c) => c.id === product.category_id) ||
            managedCategories.find((c) => c.name === product.category);

        setData({
            product_type: product.product_type,
            brand_name: product.brand_name,
            generic_name: product.generic_name || '',
            dosage_strength: product.dosage_strength || '',
            dosage_form: product.dosage_form || '',
            category_id: matchedCat ? matchedCat.id : (product.category_id ?? null),
            category: matchedCat ? matchedCat.name : (product.category || ''),
            location_id: product.location_id ?? null,
            sku: product.sku,
            barcode: product.barcode || '',
            classification: product.classification,
            requires_prescription: product.requires_prescription,
            is_vatable: product.is_vatable,
            sc_pwd_discountable: product.sc_pwd_discountable,
            track_batch_expiry: product.track_batch_expiry ?? (product.product_type === 'medicine'),
            reorder_level: product.reorder_level,
            storage_conditions: product.storage_conditions || '',
            description: product.description || '',
            is_active: product.is_active,
            initial_stock: 0,
            initial_batch_number: defaultInitialBatch,
            initial_expiry_date: '',
            initial_supplier_name: '',
            units: formattedUnits,
        });
        setIsModalOpen(true);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        // Ensure at least one unit is marked as base unit
        const hasBaseUnit = data.units.some((u) => u.is_base_unit);
        if (!hasBaseUnit && data.units.length > 0) {
            data.units[0].is_base_unit = true;
        }

        if (editingProduct) {
            put(`/admin/products/${editingProduct.id}`, {
                onSuccess: () => {
                    message.success(`Item '${data.brand_name}' updated.`);
                    setIsModalOpen(false);
                    refreshProducts();
                },
            });
        } else {
            post('/admin/products', {
                onSuccess: () => {
                    message.success(`Item '${data.brand_name}' created.`);
                    setIsModalOpen(false);
                    refreshProducts();
                },
            });
        }
    };

    const handleToggleStatus = (product: Product) => {
        router.patch(
            `/admin/products/${product.id}/toggle`,
            {},
            {
                preserveScroll: true,
                onSuccess: () => {
                    message.success(`Status for '${product.brand_name}' updated.`);
                    refreshProducts();
                },
            }
        );
    };

    const handleDelete = (product: Product) => {
        router.delete(`/admin/products/${product.id}`, {
            preserveScroll: true,
            onSuccess: () => {
                message.success(`Item '${product.brand_name}' deleted.`);
                refreshProducts();
            },
        });
    };

    // Multi-unit builder helpers
    const addUnitRow = () => {
        const availableUom = unitsOfMeasure.find(
            (uom) => !data.units.some((row) => row.unit_of_measure_id === uom.id)
        ) || unitsOfMeasure[0];

        setData('units', [
            ...data.units,
            {
                unit_of_measure_id: availableUom ? availableUom.id : 1,
                conversion_factor: 10,
                price: 90.0,
                cost: 55.0,
                is_base_unit: false,
            },
        ]);
    };

    const removeUnitRow = (index: number) => {
        if (data.units.length <= 1) {
            message.warning('At least one unit of measure is required.');
            return;
        }
        const updated = data.units.filter((_, i) => i !== index);
        if (data.units[index].is_base_unit && updated.length > 0) {
            updated[0].is_base_unit = true;
            updated[0].conversion_factor = 1;
        }
        setData('units', updated);
    };

    const updateUnitRow = (index: number, field: string, value: any) => {
        const updated = [...data.units];
        updated[index] = { ...updated[index], [field]: value };
        setData('units', updated);
    };

    const setAsBaseUnit = (selectedIndex: number) => {
        const updated = data.units.map((u, i) => ({
            ...u,
            is_base_unit: i === selectedIndex,
            conversion_factor: i === selectedIndex ? 1 : u.conversion_factor,
        }));
        setData('units', updated);
    };


    const columns: ColumnsType<Product> = [
        {
            title: 'Item & Formulation Details',
            dataIndex: 'brand_name',
            key: 'brand_name',
            // Keeps item names readable instead of squeezing on narrow screens.
            onCell: () => ({ style: { minWidth: 260 } }),
            render: (_: string, record: Product) => {
                const isMed = record.product_type === 'medicine';
                const isGrocery = record.product_type === 'grocery';

                return (
                    <div className="flex items-start gap-3">
                        <div
                            className={`h-10 w-10 rounded-xl flex items-center justify-center font-bold text-lg shrink-0 mt-0.5 ${
                                isMed
                                    ? 'bg-emerald-50 text-emerald-600'
                                    : isGrocery
                                    ? 'bg-blue-50 text-blue-600'
                                    : 'bg-purple-50 text-purple-600'
                            }`}
                        >
                            {isMed ? (
                                <MedicineBoxOutlined />
                            ) : isGrocery ? (
                                <ShoppingCartOutlined />
                            ) : (
                                <SafetyCertificateOutlined />
                            )}
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="font-extrabold text-slate-900 text-sm">{record.brand_name}</span>
                                {record.dosage_strength && (
                                    <Tag className="text-[10px] font-bold m-0 bg-slate-100 text-slate-700 border-slate-200">
                                        {record.dosage_strength}
                                    </Tag>
                                )}
                            </div>

                            {isMed && record.generic_name ? (
                                <div className="text-xs text-slate-500 font-medium italic mt-0.5">
                                    {record.generic_name} {record.dosage_form ? `• ${record.dosage_form}` : ''}
                                    {(record.product_category?.name || record.category) && (
                                        <span className="not-italic text-slate-400">
                                            {' '}• {record.product_category?.name || record.category}
                                        </span>
                                    )}
                                </div>
                            ) : (
                                <div className="text-xs text-slate-500 font-medium mt-0.5">
                                    {record.product_category?.name || record.category || 'Uncategorized'} {record.dosage_form ? `• ${record.dosage_form}` : ''}
                                </div>
                            )}

                            <div className="text-[11px] text-slate-400 mt-0.5">
                                SKU: <span className="font-mono text-slate-600">{record.sku}</span>
                                {record.barcode && (
                                    <span className="ml-2">
                                        Barcode: <span className="font-mono text-slate-600">{record.barcode}</span>
                                    </span>
                                )}
                            </div>

                            {record.location?.name && (
                                <div className="text-[11px] mt-0.5 inline-flex items-center gap-1 font-semibold text-indigo-700">
                                    <EnvironmentOutlined />
                                    {record.location.name}
                                </div>
                            )}
                        </div>
                    </div>
                );
            },
        },
        {
            title: 'Department & Pricing',
            key: 'department_pricing',
            onCell: () => ({ style: { minWidth: 180 } }),
            render: (_: any, record: Product) => {
                const type = record.product_type;
                const department =
                    type === 'medicine' ? (
                        <div className="flex flex-wrap gap-1">
                            <Tag color="green" className="font-bold text-[10px] uppercase m-0">
                                💊 Medicine
                            </Tag>
                            {record.classification === 'prescription' ? (
                                <Tag color="orange" className="font-semibold text-[10px] m-0 inline-flex items-center gap-1">
                                    <FileProtectOutlined /> Rx
                                </Tag>
                            ) : (
                                <Tag color="blue" className="font-semibold text-[10px] m-0">
                                    OTC
                                </Tag>
                            )}
                        </div>
                    ) : type === 'grocery' ? (
                        <Tag color="cyan" className="font-bold text-[10px] uppercase m-0">
                            🛒 Grocery / Care
                        </Tag>
                    ) : (
                        <Tag color="purple" className="font-bold text-[10px] uppercase m-0">
                            🩹 Medical Supply
                        </Tag>
                    );

                return (
                    <div className="flex flex-col items-start gap-1.5">
                        {department}
                        <div className="flex flex-col items-start gap-1">
                            {record.units && record.units.length > 0 ? (
                                record.units.map((u) => (
                                    <span
                                        key={u.id || u.unit_of_measure_id}
                                        className={`block text-[11px] px-2 py-0.5 rounded-md font-mono font-semibold border whitespace-nowrap ${
                                            u.is_base_unit
                                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                                : 'bg-slate-50 text-slate-700 border-slate-200'
                                        }`}
                                    >
                                        ₱{Number(u.price).toFixed(2)} / {u.unit_of_measure?.short_code || 'unit'}
                                        {u.is_base_unit && <span className="text-[10px] text-emerald-600 ml-1">★ Base</span>}
                                    </span>
                                ))
                            ) : (
                                <span className="text-xs text-slate-400">No units set</span>
                            )}
                        </div>
                    </div>
                );
            },
        },
        {
            title: 'Senior / PWD 20%',
            dataIndex: 'sc_pwd_discountable',
            key: 'sc_pwd_discountable',
            render: (isDiscountable: boolean, record: Product) => (
                <div>
                    {isDiscountable ? (
                        <Tooltip title="Eligible for 20% statutory discount + VAT exemption under RA 9994 (Senior Citizens) & RA 10754 (PWD).">
                            <Tag color="gold" className="font-bold text-[11px] px-2 py-0.5 flex items-center gap-1 w-fit">
                                <IdcardOutlined /> SC/PWD Eligible
                            </Tag>
                        </Tooltip>
                    ) : (
                        <Tooltip title="Standard grocery / non-medical goods are not subject to the 20% medicine discount per BIR rules.">
                            <Tag color="default" className="text-[11px] text-slate-500">
                                Non-Discountable
                            </Tag>
                        </Tooltip>
                    )}
                </div>
            ),
        },
        {
            title: 'Current Stock',
            key: 'stock',
            render: (_: any, record: Product) => {
                const stock = record.total_stock ?? 0;
                const baseUnitName = record.base_unit?.unit_of_measure?.short_code || 'pcs';
                const isOutOfStock = stock <= 0;
                const isLowStock = stock <= record.reorder_level;
                const usesFefo = record.track_batch_expiry ?? (record.product_type === 'medicine');

                return (
                    <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`font-mono font-bold text-xs ${
                                isOutOfStock ? 'text-red-600' : isLowStock ? 'text-amber-600' : 'text-emerald-700'
                            }`}>
                                {stock.toLocaleString()} {baseUnitName}
                            </span>
                            <Tag color={usesFefo ? 'gold' : 'default'} className="text-[10px] m-0 px-1 py-0 font-semibold">
                                {usesFefo ? 'FEFO' : 'Simple'}
                            </Tag>
                            {isOutOfStock ? (
                                <Tag color="error" className="text-[10px] m-0 px-1 py-0">Out of Stock</Tag>
                            ) : isLowStock ? (
                                <Tag color="warning" className="text-[10px] m-0 px-1 py-0">Low Stock</Tag>
                            ) : null}
                        </div>
                        <div className="flex items-center gap-1 flex-wrap">
                            {usesFefo ? (
                                <>
                                    <Tooltip title="Receive a new batch with lot number & expiry date">
                                        <Button
                                            size="small"
                                            type="dashed"
                                            icon={<PlusOutlined />}
                                            onClick={() => setReceiveBatchProduct(record)}
                                            className="text-[11px] h-6 px-2 text-amber-700 border-amber-300 hover:border-amber-500"
                                        >
                                            Batch
                                        </Button>
                                    </Tooltip>
                                    <Tooltip title="Correct the count of an existing batch (damage, expiry, physical count)">
                                        <Button
                                            size="small"
                                            type="dashed"
                                            onClick={() => setAdjustBatchProduct(record)}
                                            className="text-[11px] h-6 px-2 text-slate-600 hover:text-emerald-700 hover:border-emerald-500"
                                        >
                                            Adjust
                                        </Button>
                                    </Tooltip>
                                </>
                            ) : (
                                <>
                                    <Tooltip title="Receive delivery or returned items">
                                        <Button
                                            size="small"
                                            type="dashed"
                                            icon={<PlusOutlined />}
                                            onClick={() => setStockModal({ product: record, mode: 'purchase_receiving' })}
                                            className="text-[11px] h-6 px-2 text-emerald-700 border-emerald-300 hover:border-emerald-500"
                                        >
                                            Stock In
                                        </Button>
                                    </Tooltip>
                                    <Tooltip title="Stock out, damaged/expired, or physical count">
                                        <Button
                                            size="small"
                                            type="dashed"
                                            onClick={() => setStockModal({ product: record, mode: 'physical_count' })}
                                            className="text-[11px] h-6 px-2 text-slate-600 hover:text-emerald-700 hover:border-emerald-500"
                                        >
                                            Adjust
                                        </Button>
                                    </Tooltip>
                                </>
                            )}
                            <Link href={`/admin/inventory-adjustments?product_id=${record.id}`}>
                                <Button
                                    size="small"
                                    type="text"
                                    className="text-[11px] h-6 px-1.5 text-emerald-700 hover:bg-emerald-50 font-semibold"
                                >
                                    Stock Card
                                </Button>
                            </Link>
                        </div>
                    </div>
                );
            },
        },
        {
            title: 'Status',
            dataIndex: 'is_active',
            key: 'is_active',
            render: (isActive: boolean, record: Product) => (
                <div className="flex items-center gap-2">
                    <Switch
                        size="small"
                        checked={isActive}
                        onChange={() => handleToggleStatus(record)}
                        className={isActive ? 'bg-emerald-600' : 'bg-slate-300'}
                    />
                    <span className={`text-xs font-semibold ${isActive ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {isActive ? 'Active' : 'Inactive'}
                    </span>
                </div>
            ),
        },
        {
            title: 'Actions',
            key: 'actions',
            align: 'right',
            // Stays visible on the right while the table scrolls sideways on phones.
            fixed: 'right',
            width: 96,
            render: (_: any, record: Product) => (
                <Space size="small">
                    <Tooltip title="Edit Product">
                        <Button
                            type="text"
                            icon={<EditOutlined className="text-slate-600 hover:text-emerald-600" />}
                            onClick={() => openEditModal(record)}
                        />
                    </Tooltip>

                    <Popconfirm
                        title="Delete Item?"
                        description={`Are you sure you want to delete '${record.brand_name}'?`}
                        onConfirm={() => handleDelete(record)}
                        okText="Yes, Delete"
                        cancelText="Cancel"
                        okButtonProps={{ danger: true }}
                    >
                        <Tooltip title="Delete">
                            <Button type="text" danger icon={<DeleteOutlined />} />
                        </Tooltip>
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    return (
        <AdminLayout
            breadcrumbs={[
                {
                    title: 'Product Masterlist',
                    href: '/admin/products',
                },
            ]}
        >
            <Head title="Product Masterlist" />

            <div className="space-y-5">
                {/* PAGE HEADER */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
                    <div>
                        <div className="flex items-center gap-2 mb-1">
                            <Tag color="green" className="font-bold text-[10px] uppercase m-0">
                                Unified Masterlist
                            </Tag>
                            <span className="text-xs text-slate-400 font-semibold">
                                Medicines, Groceries & Supplies
                            </span>
                        </div>
                        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 m-0">
                            Product Masterlist
                        </h1>
                        <p className="text-slate-500 text-xs sm:text-sm mt-0.5 m-0">
                            Manage pharmaceutical formulas with Generics Act compliance, alongside toiletries, baby care, and grocery convenience items.
                        </p>
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto">
                        <Button
                            icon={<ShoppingCartOutlined />}
                            size="large"
                            onClick={() => openCreateModal('grocery')}
                            className="flex-1 sm:flex-none bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100 font-bold rounded-xl h-11 px-4"
                        >
                            + Grocery
                        </Button>
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            size="large"
                            onClick={() => openCreateModal('medicine')}
                            className="flex-1 sm:flex-none bg-emerald-600 hover:bg-emerald-700 font-bold border-none rounded-xl h-11 px-5 shadow-sm"
                        >
                            + Medicine
                        </Button>
                    </div>
                </div>

                {/* SEGMENTED DEPARTMENT TABS (scrolls sideways on phones) */}
                <div className="bg-white p-2 rounded-2xl border border-slate-200/90 shadow-xs overflow-x-auto">
                    <Segmented
                        size="large"
                        value={typeFilter}
                        onChange={handleTypeChange}
                        block
                        className="min-w-160"
                        options={[
                            { label: `All Items (${typeCounts.all})`, value: 'all' },
                            { label: `💊 Medicines (${typeCounts.medicine})`, value: 'medicine' },
                            { label: `🛒 Groceries & Toiletries (${typeCounts.grocery})`, value: 'grocery' },
                            { label: `🩹 Medical Supplies (${typeCounts.medical_supply})`, value: 'medical_supply' },
                        ]}
                    />
                </div>

                {/* SEARCH & FILTERS BAR */}
                <Card className="rounded-2xl border-slate-200 shadow-xs" styles={{ body: { padding: '16px' } }}>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-5">
                            <Input
                                placeholder="Search by Brand, Generic, SKU, Barcode, or Size..."
                                prefix={<SearchOutlined className="text-slate-400" />}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                onPressEnter={() => handleSearch()}
                                className="rounded-xl"
                                allowClear
                            />
                        </div>

                        <div className="sm:col-span-3">
                            <Select
                                placeholder="Filter Category"
                                value={categoryFilter || undefined}
                                onChange={(val) => setCategoryFilter(val || '')}
                                className="w-full"
                                allowClear
                                options={[
                                    { label: 'All Categories', value: '' },
                                    ...categories.map((c) => ({ label: c, value: c })),
                                ]}
                            />
                        </div>

                        <div className="sm:col-span-2">
                            <Select
                                placeholder="Status"
                                value={statusFilter !== '' ? statusFilter : undefined}
                                onChange={(val) => setStatusFilter(val || '')}
                                className="w-full"
                                allowClear
                                options={[
                                    { label: 'All Statuses', value: '' },
                                    { label: 'Active Only', value: 'active' },
                                    { label: 'Inactive Only', value: 'inactive' },
                                ]}
                            />
                        </div>

                        <div className="sm:col-span-2 flex items-center gap-2">
                            <Button
                                type="primary"
                                onClick={() => handleSearch()}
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

                {/* TABLE CARD */}
                <Card className="rounded-2xl border-slate-200 shadow-xs overflow-hidden" styles={{ body: { padding: 0 } }}>
                    <Table
                        columns={columns}
                        dataSource={rows}
                        rowKey="id"
                        loading={loading}
                        // Horizontal scroll on small screens; columns keep their natural width.
                        // scroll={{ x: 'max-content' }}
                        pagination={{
                            current: pagination.current,
                            pageSize: pagination.pageSize,
                            total: pagination.total,
                            showTotal: (total) => `Total ${total} items`,
                            showSizeChanger: true,
                            pageSizeOptions: [10, 20, 50, 100],
                            responsive: true,
                            onChange: (page, pageSize) => {
                                const last = lastQueryRef.current;
                                void fetchProducts(
                                    last?.filters ?? currentFilters(),
                                    pageSize !== pagination.pageSize ? 1 : page,
                                    pageSize
                                );
                            },
                        }}
                    />
                </Card>
            </div>

            {/* CREATE / EDIT PRODUCT MODAL */}
            <Modal
                title={
                    <div className="flex items-center gap-2 text-slate-900 font-bold text-base pb-2 border-b border-slate-100">
                        {data.product_type === 'medicine' ? (
                            <MedicineBoxOutlined className="text-emerald-600" />
                        ) : data.product_type === 'grocery' ? (
                            <ShoppingCartOutlined className="text-sky-600" />
                        ) : (
                            <SafetyCertificateOutlined className="text-purple-600" />
                        )}
                        <span>
                            {editingProduct
                                ? `Edit ${data.brand_name || 'Product'}`
                                : `New ${
                                      data.product_type === 'medicine'
                                          ? 'Medicine'
                                          : data.product_type === 'grocery'
                                          ? 'Grocery Item'
                                          : 'Medical Supply'
                                  }`}
                        </span>
                    </div>
                }
                open={isModalOpen}
                onCancel={() => setIsModalOpen(false)}
                maskClosable={false}
                footer={null}
                width={760}
                className="rounded-2xl"
            >
                <form
                    onSubmit={handleSubmit}
                    onKeyDown={(e) => {
                        // Prevent Enter inside inputs from submitting the form (and closing the modal)
                        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
                            e.preventDefault();
                        }
                    }}
                    className="space-y-4 pt-2"
                >
                    {/* DEPARTMENT SELECTOR RADIO */}
                    <div className="p-3 bg-slate-100 rounded-xl flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-700 uppercase">Product Department:</span>
                        <Radio.Group
                            value={data.product_type}
                            onChange={(e) => {
                                const newType = e.target.value as ProductType;
                                const nextDefaultCat = managedCategories.find(
                                    (c) => c.is_active && c.department === newType
                                );
                                setData((prev) => ({
                                    ...prev,
                                    product_type: newType,
                                    category_id: nextDefaultCat ? nextDefaultCat.id : null,
                                    category: nextDefaultCat ? nextDefaultCat.name : '',
                                    sc_pwd_discountable: newType === 'medicine' || newType === 'medical_supply',
                                    track_batch_expiry: newType === 'medicine',
                                    classification: newType === 'medicine' ? 'otc' : 'general',
                                    requires_prescription: false,
                                }));
                            }}
                        >
                            <Radio.Button value="medicine" className="font-semibold">💊 Medicine</Radio.Button>
                            <Radio.Button value="grocery" className="font-semibold">🛒 Grocery / Care</Radio.Button>
                            <Radio.Button value="medical_supply" className="font-semibold">🩹 Medical Supply</Radio.Button>
                        </Radio.Group>
                    </div>

                    {/* SECTION 1: PRODUCT DETAILS */}
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                        <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                            1. Item Identification & Details
                        </span>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className={data.product_type === 'medicine' ? '' : 'sm:col-span-2'}>
                                <label className="text-xs font-bold text-slate-700 block mb-1">
                                    {data.product_type === 'medicine' ? 'Brand Name *' : 'Item / Brand Name *'}
                                </label>
                                <Input
                                    placeholder={
                                        data.product_type === 'medicine'
                                            ? 'e.g. Biogesic'
                                            : 'e.g. Safeguard Soap / Nature\'s Spring'
                                    }
                                    value={data.brand_name}
                                    onChange={(e) => setData('brand_name', e.target.value)}
                                    status={errors.brand_name ? 'error' : ''}
                                    className="rounded-xl"
                                    required
                                />
                                {errors.brand_name && (
                                    <span className="text-xs text-red-600 mt-1 block">{errors.brand_name}</span>
                                )}
                            </div>

                            {data.product_type === 'medicine' && (
                                <div>
                                    <label className="text-xs font-bold text-slate-700 block mb-1">
                                        Generic Name * (Active Molecule, RA 6675)
                                    </label>
                                    <Input
                                        placeholder="e.g. Paracetamol"
                                        value={data.generic_name}
                                        onChange={(e) => setData('generic_name', e.target.value)}
                                        status={errors.generic_name ? 'error' : ''}
                                        className="rounded-xl"
                                        required
                                    />
                                    {errors.generic_name && (
                                        <span className="text-xs text-red-600 mt-1 block">{errors.generic_name}</span>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="text-xs font-bold text-slate-700 block mb-1">
                                    {data.product_type === 'medicine' ? 'Dosage Strength' : 'Net Content / Size'}
                                </label>
                                <Input
                                    placeholder={data.product_type === 'medicine' ? 'e.g. 500mg' : 'e.g. 500ml, 135g, Large'}
                                    value={data.dosage_strength}
                                    onChange={(e) => setData('dosage_strength', e.target.value)}
                                    className="rounded-xl"
                                />
                            </div>

                            <div>
                                <label className="text-xs font-bold text-slate-700 block mb-1">
                                    {data.product_type === 'medicine' ? 'Dosage Form' : 'Packaging Type'}
                                </label>
                                <Select
                                    value={data.dosage_form}
                                    onChange={(val) => setData('dosage_form', val)}
                                    className="w-full"
                                    options={
                                        data.product_type === 'medicine'
                                            ? [
                                                  { label: 'Tablet', value: 'Tablet' },
                                                  { label: 'Capsule', value: 'Capsule' },
                                                  { label: 'Syrup', value: 'Syrup' },
                                                  { label: 'Suspension', value: 'Suspension' },
                                                  { label: 'Nebule', value: 'Nebule' },
                                                  { label: 'Drops', value: 'Drops' },
                                                  { label: 'Ointment / Cream', value: 'Ointment / Cream' },
                                              ]
                                            : [
                                                  { label: 'Bottle', value: 'Bottle' },
                                                  { label: 'Bar', value: 'Bar' },
                                                  { label: 'Tube', value: 'Tube' },
                                                  { label: 'Pack', value: 'Pack' },
                                                  { label: 'Can / Tin', value: 'Can' },
                                                  { label: 'Box', value: 'Box' },
                                                  { label: 'Sachet', value: 'Sachet' },
                                              ]
                                    }
                                />
                            </div>

                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="text-xs font-bold text-slate-700">
                                        Product Category
                                    </label>
                                    <Link
                                        href="/admin/categories"
                                        className="text-[11px] font-bold text-emerald-600 hover:text-emerald-700"
                                    >
                                        Manage →
                                    </Link>
                                </div>
                                <Select
                                    showSearch
                                    allowClear
                                    placeholder="Select category..."
                                    optionFilterProp="label"
                                    value={data.category_id ?? undefined}
                                    onChange={(val) => {
                                        const selected = managedCategories.find((c) => c.id === val);
                                        setData((prev) => ({
                                            ...prev,
                                            category_id: val ?? null,
                                            category: selected ? selected.name : '',
                                        }));
                                    }}
                                    className="w-full"
                                    options={[
                                        ...managedCategories
                                            .filter((c) => (c.is_active || c.id === data.category_id) && c.department === data.product_type)
                                            .map((c) => ({ label: c.name, value: c.id })),
                                        ...managedCategories
                                            .filter((c) => (c.is_active || c.id === data.category_id) && c.department !== data.product_type)
                                            .map((c) => ({ label: `${c.name} (${c.department.replace('_', ' ')})`, value: c.id })),
                                    ]}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs font-bold text-slate-700 block mb-1">
                                    SKU Code *
                                </label>
                                <Input
                                    placeholder="e.g. SAF-WHT-135G"
                                    value={data.sku}
                                    onChange={(e) => setData('sku', e.target.value.toUpperCase())}
                                    status={errors.sku ? 'error' : ''}
                                    className="rounded-xl font-mono text-sm"
                                    required
                                />
                                {errors.sku && <span className="text-xs text-red-600 mt-1 block">{errors.sku}</span>}
                            </div>

                            <div>
                                <label className="text-xs font-bold text-slate-700 block mb-1">
                                    Barcode (EAN-13 / Scanner)
                                </label>
                                <Input
                                    prefix={<BarcodeOutlined className="text-slate-400" />}
                                    placeholder="4902430123456"
                                    value={data.barcode}
                                    onChange={(e) => setData('barcode', e.target.value)}
                                    status={errors.barcode ? 'error' : ''}
                                    className="rounded-xl font-mono text-sm"
                                />
                                {errors.barcode ? (
                                    <span className="text-xs text-red-600 mt-1 block">{errors.barcode}</span>
                                ) : (
                                    <span className="text-[11px] text-slate-400 mt-1 block">Optional. Must be unique if provided.</span>
                                )}
                            </div>
                        </div>

                        {/* SHELF / STORAGE LOCATION */}
                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <label className="text-xs font-bold text-slate-700">
                                    Shelf / Location
                                </label>
                                <Link
                                    href="/admin/locations"
                                    className="text-[11px] font-bold text-emerald-600 hover:text-emerald-700"
                                >
                                    Manage →
                                </Link>
                            </div>
                            <Select
                                showSearch={{ optionFilterProp: 'label' }}
                                allowClear
                                placeholder={locations.length ? 'Where is this item kept? e.g. Shelf A-3' : 'No locations yet — add them in Locations'}
                                value={data.location_id ?? undefined}
                                onChange={(val) => setData('location_id', val ?? null)}
                                status={errors.location_id ? 'error' : ''}
                                className="w-full"
                                prefix={<EnvironmentOutlined className="text-slate-400" />}
                                options={locations
                                    .filter((l) => l.is_active || l.id === data.location_id)
                                    .map((l) => ({
                                        label: l.is_active ? l.name : `${l.name} (hidden)`,
                                        value: l.id,
                                    }))}
                            />
                            {errors.location_id ? (
                                <span className="text-xs text-red-600 mt-1 block">{errors.location_id}</span>
                            ) : (
                                <span className="text-[11px] text-slate-400 mt-1 block">
                                    Shown on the cashier POS search results so staff can find the item.
                                </span>
                            )}
                        </div>
                    </div>

                    {/* SECTION 2: SENIOR CITIZEN & TAX SETTINGS */}
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                        <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                            2. Regulatory & Philippine Statutory Discount Rules
                        </span>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {data.product_type === 'medicine' ? (
                                <div>
                                    <label className="text-xs font-bold text-slate-700 block mb-1">
                                        Prescription Classification
                                    </label>
                                    <Select
                                        value={data.classification}
                                        onChange={(val) => {
                                            setData((prev) => ({
                                                ...prev,
                                                classification: val,
                                                requires_prescription: val !== 'otc',
                                            }));
                                        }}
                                        className="w-full"
                                        options={[
                                            { label: 'OTC (Over-The-Counter)', value: 'otc' },
                                            { label: 'Rx (Prescription Required)', value: 'prescription' },
                                            { label: 'Dangerous Drug / S-2 Controlled', value: 'dangerous_drug' },
                                        ]}
                                    />
                                </div>
                            ) : (
                                <div>
                                    <label className="text-xs font-bold text-slate-700 block mb-1">
                                        Item Classification
                                    </label>
                                    <Select
                                        value="general"
                                        disabled
                                        className="w-full"
                                        options={[{ label: 'General Consumer Retail', value: 'general' }]}
                                    />
                                </div>
                            )}

                            <div>
                                <label className="text-xs font-bold text-slate-700 block mb-1">
                                    Senior Citizen / PWD 20% Discount Status
                                </label>
                                <Select
                                    value={data.sc_pwd_discountable ? 'eligible' : 'ineligible'}
                                    onChange={(val) => setData('sc_pwd_discountable', val === 'eligible')}
                                    className="w-full"
                                    options={[
                                        { label: 'Eligible (20% Off + VAT Exemption)', value: 'eligible' },
                                        { label: 'Ineligible (Standard Grocery / Retail)', value: 'ineligible' },
                                    ]}
                                />
                            </div>
                        </div>

                        {!data.sc_pwd_discountable && (
                            <div className="p-2 bg-slate-100 rounded-lg text-[11px] text-slate-600">
                                ℹ️ Standard groceries and toiletries are excluded from the 20% Senior/PWD medicine discount per BIR/DTI regulations.
                            </div>
                        )}

                        <div className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200">
                            <div>
                                <span className="font-bold text-xs text-slate-800 block">
                                    Track Batch & Expiry Dates (FEFO Mode)
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                    {data.track_batch_expiry
                                        ? 'ON — Requires Lot No. & Expiry Date via Batches & Expiry (standard for Medicines & perishable goods like milk formula).'
                                        : 'OFF — Uses Simple Stock In/Out without lot or expiry dates (ideal for standard groceries, toiletries & supplies).'}
                                </span>
                            </div>
                            <Switch
                                checked={data.track_batch_expiry}
                                onChange={(val) => setData('track_batch_expiry', val)}
                                className={data.track_batch_expiry ? 'bg-emerald-600' : 'bg-slate-300'}
                            />
                        </div>
                    </div>

                    {/* SECTION 3: MULTI-UNIT PACKAGING & PRICE MATRIX */}
                    <div className="p-3 bg-emerald-50/50 rounded-xl border border-emerald-200 space-y-3">
                        <div className="flex items-center justify-between">
                            <div>
                                <span className="text-xs font-bold text-emerald-900 uppercase tracking-wider block">
                                    3. Dispensing Units & Price Matrix
                                </span>
                                <span className="text-[11px] text-emerald-700">
                                    Set base dispensing price and bulk pack prices (e.g. 1 Bar = ₱52, 3-Pack = ₱150).
                                </span>
                            </div>

                            <Button
                                size="small"
                                type="dashed"
                                icon={<PlusOutlined />}
                                onClick={addUnitRow}
                                className="border-emerald-600 text-emerald-700 font-bold text-xs rounded-lg"
                            >
                                Add Packaging Tier
                            </Button>
                        </div>

                        <div className="space-y-2">
                            {data.units.map((unitRow, index) => (
                                <div
                                    key={index}
                                    className="p-2.5 bg-white rounded-xl border border-slate-200 flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs"
                                >
                                    <div className="w-full sm:w-44 shrink-0">
                                        <label className="text-[10px] font-bold text-slate-500 block">Unit Type</label>
                                        <Select
                                            size="middle"
                                            value={unitRow.unit_of_measure_id}
                                            onChange={(val) => updateUnitRow(index, 'unit_of_measure_id', val)}
                                            className="w-full"
                                            options={unitsOfMeasure.map((u) => ({
                                                label: `${u.name} (${u.short_code})`,
                                                value: u.id,
                                            }))}
                                        />
                                    </div>

                                    <div className="w-24 shrink-0">
                                        <label className="text-[10px] font-bold text-slate-500 block">
                                            {unitRow.is_base_unit ? 'Base Factor' : 'Qty in Base'}
                                        </label>
                                        <InputNumber
                                            min={1}
                                            disabled={unitRow.is_base_unit}
                                            value={unitRow.conversion_factor}
                                            onChange={(val) => updateUnitRow(index, 'conversion_factor', val || 1)}
                                            className="w-full rounded-lg"
                                        />
                                    </div>

                                    <div className="flex-1 min-w-25">
                                        <label className="text-[10px] font-bold text-slate-500 block">
                                            Unit Cost (₱)
                                        </label>
                                        <InputNumber
                                            min={0}
                                            step={0.25}
                                            value={unitRow.cost}
                                            onChange={(val) => updateUnitRow(index, 'cost', val ?? 0)}
                                            className="w-full rounded-lg font-mono"
                                            prefix="₱"
                                        />
                                    </div>

                                    <div className="flex-1 min-w-25">
                                        <label className="text-[10px] font-bold text-slate-500 block">
                                            Selling Price (₱) *
                                        </label>
                                        <InputNumber
                                            min={0}
                                            step={0.25}
                                            value={unitRow.price}
                                            onChange={(val) => updateUnitRow(index, 'price', val || 0)}
                                            className="w-full rounded-lg font-mono font-bold"
                                            prefix="₱"
                                        />
                                    </div>

                                    <div className="w-28 shrink-0">
                                        <label className="text-[10px] font-bold text-slate-500 block">
                                            Base Unit?
                                        </label>
                                        <Button
                                            size="small"
                                            type={unitRow.is_base_unit ? 'primary' : 'default'}
                                            onClick={() => setAsBaseUnit(index)}
                                            className={
                                                unitRow.is_base_unit
                                                    ? 'bg-emerald-600 border-none font-bold text-[10px] w-full'
                                                    : 'text-slate-600 text-[10px] w-full'
                                            }
                                        >
                                            {unitRow.is_base_unit ? '★ Base Unit' : 'Set as Base'}
                                        </Button>
                                    </div>

                                    <div className="shrink-0 pt-3">
                                        <Button
                                            type="text"
                                            danger
                                            size="small"
                                            icon={<DeleteOutlined />}
                                            disabled={unitRow.is_base_unit && data.units.length > 1}
                                            onClick={() => removeUnitRow(index)}
                                            title="Remove unit tier"
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* SECTION 4: INITIAL / OPENING STOCK & REORDER ALERT */}
                    {!editingProduct ? (
                        <div className="p-3 bg-amber-50/40 rounded-xl border border-amber-200/90 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <div>
                                    <span className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                                        4. Initial / Opening Stock Quantity (First-Time Encoding)
                                    </span>
                                    <span className="text-[11px] text-slate-600">
                                        Enter starting shelf quantity in{' '}
                                        <strong>{baseUnitLabel}</strong> so this item is immediately stocked and audited. Leave at 0 to stock later.
                                    </span>
                                </div>
                                <Tag color="emerald" className="m-0 text-[10px] font-bold uppercase shrink-0">
                                    Optional
                                </Tag>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                                <div className="sm:col-span-7">
                                    <label className="text-xs font-bold text-slate-700 block mb-1">
                                        Initial Stock Quantity ({baseUnitShortCode})
                                    </label>
                                    <InputNumber
                                        min={0}
                                        precision={0}
                                        value={data.initial_stock}
                                        onChange={(val) =>
                                            setData('initial_stock', Math.max(0, Math.floor(Number(val ?? 0))))
                                        }
                                        className="w-full rounded-xl font-mono font-bold"
                                        size="middle"
                                    />
                                    {errors.initial_stock && (
                                        <span className="text-xs text-red-600 mt-1 block">{errors.initial_stock}</span>
                                    )}
                                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                        <span className="text-[11px] text-slate-400">Quick qty:</span>
                                        {[0, 10, 25, 50, 100, 500].map((preset) => (
                                            <button
                                                key={preset}
                                                type="button"
                                                onClick={() => setData('initial_stock', preset)}
                                                className={`text-[11px] px-2 py-0.5 rounded font-mono font-semibold cursor-pointer border transition-colors ${
                                                    data.initial_stock === preset
                                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                                        : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                                                }`}
                                            >
                                                {preset}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="sm:col-span-5">
                                    <label className="text-xs font-bold text-slate-700 block mb-1">
                                        Low-Stock Reorder Alert ({baseUnitShortCode})
                                    </label>
                                    <InputNumber
                                        min={0}
                                        precision={0}
                                        value={data.reorder_level}
                                        onChange={(val) =>
                                            setData('reorder_level', Math.max(0, Math.floor(Number(val ?? 0))))
                                        }
                                        className="w-full rounded-xl font-mono"
                                    />
                                    {errors.reorder_level && (
                                        <span className="text-xs text-red-600 mt-1 block">{errors.reorder_level}</span>
                                    )}
                                </div>
                            </div>

                            {data.track_batch_expiry && data.initial_stock > 0 && (
                                <div className="p-3 bg-white rounded-xl border border-amber-200 space-y-2.5">
                                    <div className="text-[11px] font-bold text-amber-900">
                                        FEFO Opening Batch Details (Required because Track Batch & Expiry is ON)
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div>
                                            <label className="text-xs font-bold text-slate-700 block mb-1">
                                                Batch / Lot Number
                                            </label>
                                            <Input
                                                placeholder={defaultInitialBatch}
                                                value={data.initial_batch_number}
                                                onChange={(e) =>
                                                    setData('initial_batch_number', e.target.value.toUpperCase())
                                                }
                                                status={errors.initial_batch_number ? 'error' : ''}
                                                className="rounded-xl font-mono text-xs"
                                            />
                                            {errors.initial_batch_number && (
                                                <span className="text-xs text-red-600 mt-1 block">
                                                    {errors.initial_batch_number}
                                                </span>
                                            )}
                                        </div>

                                        <div>
                                            <label className="text-xs font-bold text-slate-700 block mb-1">
                                                Expiry Date <span className="text-red-500">*</span>
                                            </label>
                                            <Input
                                                type="date"
                                                min={minExpiryDate}
                                                value={data.initial_expiry_date}
                                                onChange={(e) => setData('initial_expiry_date', e.target.value)}
                                                status={errors.initial_expiry_date ? 'error' : ''}
                                                className="rounded-xl text-xs"
                                                required
                                            />
                                            {errors.initial_expiry_date && (
                                                <span className="text-xs text-red-600 mt-1 block">
                                                    {errors.initial_expiry_date}
                                                </span>
                                            )}
                                        </div>

                                        <div>
                                            <label className="text-xs font-bold text-slate-700 block mb-1">
                                                Supplier (Optional)
                                            </label>
                                            <Input
                                                placeholder="e.g. Unilab / Opening Stock"
                                                value={data.initial_supplier_name}
                                                onChange={(e) => setData('initial_supplier_name', e.target.value)}
                                                className="rounded-xl text-xs"
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <span className="text-xs font-bold text-slate-800 block">
                                    Current Recorded Balance:{' '}
                                    <span className="font-mono text-emerald-700">
                                        {(editingProduct.total_stock ?? 0).toLocaleString()} {baseUnitShortCode}
                                    </span>
                                </span>
                                <span className="text-[11px] text-slate-500">
                                    Use <strong>Update Qty</strong> or <strong>FEFO Batches</strong> on the table to record audited stock adjustments.
                                </span>
                            </div>
                            <div className="w-full sm:w-48 shrink-0">
                                <label className="text-[11px] font-bold text-slate-700 block mb-1">
                                    Reorder Alert ({baseUnitShortCode})
                                </label>
                                <InputNumber
                                    min={0}
                                    precision={0}
                                    value={data.reorder_level}
                                    onChange={(val) =>
                                        setData('reorder_level', Math.max(0, Math.floor(Number(val ?? 0))))
                                    }
                                    className="w-full rounded-xl font-mono"
                                />
                            </div>
                        </div>
                    )}

                    {/* MODAL ACTIONS */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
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
                            {editingProduct ? 'Update Item' : 'Save Item'}
                        </Button>
                    </div>
                </form>
            </Modal>

            {/* QUICK STOCK ACTIONS */}
            <ReceiveBatchModal
                product={receiveBatchProduct}
                onClose={() => {
                    setReceiveBatchProduct(null);
                    refreshProducts();
                }}
            />
            <AdjustBatchModal
                product={adjustBatchProduct}
                onClose={() => {
                    setAdjustBatchProduct(null);
                    refreshProducts();
                }}
            />
            <StockInOutModal
                product={stockModal?.product ?? null}
                initialMode={stockModal?.mode}
                onClose={() => {
                    setStockModal(null);
                    refreshProducts();
                }}
            />
        </AdminLayout>
    );
}
