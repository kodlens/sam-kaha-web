import React, { useMemo, useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import AdminLayout from '@/layouts/admin-layout';
import {
    Table,
    Button,
    Input,
    Select,
    Tag,
    Modal,
    Card,
    Segmented,
    InputNumber,
    Statistic,
    Row,
    Col,
    Tooltip,
    Empty,
    message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
    SwapOutlined,
    PlusCircleOutlined,
    MinusCircleOutlined,
    CheckSquareOutlined,
    SearchOutlined,
    ReloadOutlined,
    ArrowUpOutlined,
    ArrowDownOutlined,
    WarningOutlined,
    ShoppingCartOutlined,
    MedicineBoxOutlined,
    HistoryOutlined,
    FileDoneOutlined,
} from '@ant-design/icons';
import type { Product, StockMovement } from '@/types/pharmacy';

type TransactionMode =
    | 'purchase_receiving'
    | 'adjustment_in'
    | 'return'
    | 'adjustment_out'
    | 'waste_expired'
    | 'physical_count';

interface InventoryAdjustmentsPageProps {
    movements: StockMovement[];
    adjustableProducts: Product[];
    allProducts: Product[];
    metrics: {
        stockInToday: number;
        adjustOutToday: number;
        salesOutToday: number;
        lowSimpleStockCount: number;
    };
    filters: {
        search: string;
        product_id: number | null;
        movement_type: string;
        tracking_mode: string;
        date_from: string;
        date_to: string;
    };
}

const MODE_OPTIONS: {
    value: TransactionMode;
    label: string;
    direction: 'in' | 'out' | 'count';
    presetReasons: string[];
}[] = [
    {
        value: 'purchase_receiving',
        label: '+ Stock In (Supplier Delivery / Replenish)',
        direction: 'in',
        presetReasons: ['Supplier delivery received', 'Direct store replenishment', 'Wholesale restock'],
    },
    {
        value: 'adjustment_in',
        label: '+ Adjustment In (Surplus / Found Stock)',
        direction: 'in',
        presetReasons: ['Found stock during audit', 'Initial opening stock balance', 'Count correction (+)'],
    },
    {
        value: 'return',
        label: '+ Customer Return (Good Condition Restock)',
        direction: 'in',
        presetReasons: ['Unopened item returned by customer', 'Exchange restock'],
    },
    {
        value: 'adjustment_out',
        label: '− Stock Out (Damaged / Shrinkage / Store Use)',
        direction: 'out',
        presetReasons: ['Damaged packaging', 'Internal store/clinic use', 'Missing / shrinkage variance', 'Returned to supplier'],
    },
    {
        value: 'waste_expired',
        label: '− Spoiled / Unusable Write-Off',
        direction: 'out',
        presetReasons: ['Spoiled / Defective item write-off', 'Water / storage damage disposal'],
    },
    {
        value: 'physical_count',
        label: '= Physical Shelf Count (Set Exact Balance)',
        direction: 'count',
        presetReasons: ['Monthly physical shelf count', 'Weekly cycle count reconciliation'],
    },
];

export default function InventoryAdjustmentsIndex({
    movements,
    adjustableProducts,
    allProducts,
    metrics,
    filters,
}: InventoryAdjustmentsPageProps) {
    const [search, setSearch] = useState(filters.search || '');
    const [selectedProductFilter, setSelectedProductFilter] = useState<number | null>(filters.product_id ?? null);
    const [movementTypeFilter, setMovementTypeFilter] = useState(filters.movement_type || 'all');
    const [trackingModeFilter, setTrackingModeFilter] = useState(filters.tracking_mode || 'all');
    const [dateFrom, setDateFrom] = useState(filters.date_from || '');
    const [dateTo, setDateTo] = useState(filters.date_to || '');

    const [isModalOpen, setIsModalOpen] = useState(false);

    const defaultProd = adjustableProducts[0] || null;
    const defaultUomId = defaultProd?.base_unit?.unit_of_measure_id || defaultProd?.units?.[0]?.unit_of_measure_id || 1;

    const { data, setData, post, processing, errors, clearErrors } = useForm<{
        product_id: number | null;
        transaction_mode: TransactionMode;
        unit_of_measure_id: number | null;
        quantity: number;
        reference_note: string;
        notes: string;
    }>({
        product_id: defaultProd?.id ?? null,
        transaction_mode: 'purchase_receiving',
        unit_of_measure_id: defaultUomId,
        quantity: 1,
        reference_note: '',
        notes: '',
    });

    const selectedModalProduct = useMemo(
        () => adjustableProducts.find((p) => p.id === data.product_id) || null,
        [adjustableProducts, data.product_id]
    );

    const selectedModalUnit = useMemo(() => {
        if (!selectedModalProduct || !selectedModalProduct.units) return null;
        return (
            selectedModalProduct.units.find((u) => u.unit_of_measure_id === data.unit_of_measure_id) ||
            selectedModalProduct.base_unit ||
            selectedModalProduct.units[0] ||
            null
        );
    }, [selectedModalProduct, data.unit_of_measure_id]);

    const activeModeMeta = useMemo(
        () => MODE_OPTIONS.find((m) => m.value === data.transaction_mode) || MODE_OPTIONS[0],
        [data.transaction_mode]
    );

    // Live Before -> After calculation preview inside modal
    const preview = useMemo(() => {
        const currentBase = Number(selectedModalProduct?.total_stock ?? selectedModalProduct?.stock_quantity ?? 0);
        const factor = Math.max(1, Number(selectedModalUnit?.conversion_factor || 1));
        const qty = Math.max(0, Number(data.quantity || 0));
        const baseShort = selectedModalProduct?.base_unit?.unit_of_measure?.short_code || 'pcs';

        let delta = 0;
        if (activeModeMeta.direction === 'in') {
            delta = qty * factor;
        } else if (activeModeMeta.direction === 'out') {
            delta = -(qty * factor);
        } else {
            delta = qty * factor - currentBase;
        }

        const nextBalance = currentBase + delta;
        return {
            currentBase,
            factor,
            delta,
            nextBalance,
            baseShort,
            isInvalidNegative: nextBalance < 0,
        };
    }, [selectedModalProduct, selectedModalUnit, data.quantity, activeModeMeta]);

    // Focused Stock Card item when filtering by a single product
    const stockCardProduct = useMemo(
        () => (selectedProductFilter ? allProducts.find((p) => p.id === selectedProductFilter) || null : null),
        [allProducts, selectedProductFilter]
    );

    const runFilter = (overrides?: {
        search?: string;
        product_id?: number | null;
        movement_type?: string;
        tracking_mode?: string;
        date_from?: string;
        date_to?: string;
    }) => {
        const nextSearch = overrides?.search !== undefined ? overrides.search : search;
        const nextProd = overrides?.product_id !== undefined ? overrides.product_id : selectedProductFilter;
        const nextType = overrides?.movement_type !== undefined ? overrides.movement_type : movementTypeFilter;
        const nextMode = overrides?.tracking_mode !== undefined ? overrides.tracking_mode : trackingModeFilter;
        const nextFrom = overrides?.date_from !== undefined ? overrides.date_from : dateFrom;
        const nextTo = overrides?.date_to !== undefined ? overrides.date_to : dateTo;

        router.get(
            '/admin/inventory-adjustments',
            {
                search: nextSearch || undefined,
                product_id: nextProd || undefined,
                movement_type: nextType && nextType !== 'all' ? nextType : undefined,
                tracking_mode: nextMode && nextMode !== 'all' ? nextMode : undefined,
                date_from: nextFrom || undefined,
                date_to: nextTo || undefined,
            },
            { preserveState: true, replace: true }
        );
    };

    const handleReset = () => {
        setSearch('');
        setSelectedProductFilter(null);
        setMovementTypeFilter('all');
        setTrackingModeFilter('all');
        setDateFrom('');
        setDateTo('');
        router.get('/admin/inventory-adjustments', {}, { preserveState: true, replace: true });
    };

    const openAdjustmentModal = (presetMode: TransactionMode, presetProductId?: number) => {
        clearErrors();

        const targetProd =
            (presetProductId ? adjustableProducts.find((p) => p.id === presetProductId) : null) ||
            (selectedProductFilter ? adjustableProducts.find((p) => p.id === selectedProductFilter) : null) ||
            adjustableProducts[0] ||
            null;

        const baseUom =
            targetProd?.base_unit?.unit_of_measure_id ||
            targetProd?.units?.[0]?.unit_of_measure_id ||
            null;

        const defaultReason =
            MODE_OPTIONS.find((m) => m.value === presetMode)?.presetReasons[0] || '';

        setData({
            product_id: targetProd?.id ?? null,
            transaction_mode: presetMode,
            unit_of_measure_id: baseUom,
            quantity: presetMode === 'physical_count' ? Number(targetProd?.total_stock ?? 0) : 1,
            reference_note: '',
            notes: defaultReason,
        });
        setIsModalOpen(true);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();

        if (!data.product_id) {
            message.warning('Please select a product.');
            return;
        }
        if (preview.isInvalidNegative) {
            message.error('Resulting stock balance cannot be negative.');
            return;
        }

        post('/admin/inventory-adjustments', {
            preserveScroll: true,
            onSuccess: () => {
                message.success('Stock movement recorded successfully.');
                setIsModalOpen(false);
            },
        });
    };

    const renderMovementTag = (type: StockMovement['movement_type']) => {
        switch (type) {
            case 'purchase_receiving':
                return <Tag color="green" className="font-bold text-[11px] m-0">+ Stock Receiving</Tag>;
            case 'adjustment_in':
                return <Tag color="teal" className="font-bold text-[11px] m-0">+ Adjustment In</Tag>;
            case 'return':
                return <Tag color="cyan" className="font-bold text-[11px] m-0">+ Customer Return</Tag>;
            case 'sale':
                return <Tag color="blue" className="font-bold text-[11px] m-0">− POS Sale</Tag>;
            case 'adjustment_out':
                return <Tag color="orange" className="font-bold text-[11px] m-0">− Stock Out</Tag>;
            case 'waste_expired':
                return <Tag color="red" className="font-bold text-[11px] m-0">− Spoiled / Expired</Tag>;
            default:
                return <Tag className="text-[11px] m-0">{type}</Tag>;
        }
    };

    const columns: ColumnsType<StockMovement> = [
        {
            title: 'Date & Reference',
            key: 'reference',
            width: 190,
            render: (_: any, record: StockMovement) => (
                <div>
                    <div className="font-mono font-bold text-xs text-slate-800">
                        {record.reference_id || `#MOV-${record.id}`}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                        {new Date(record.created_at).toLocaleString([], {
                            year: 'numeric',
                            month: 'short',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                        })}
                    </div>
                </div>
            ),
        },
        {
            title: 'Item',
            key: 'product',
            render: (_: any, record: StockMovement) => {
                const prod = record.product;
                if (!prod) return <span className="text-xs text-slate-400">Deleted Item</span>;

                return (
                    <div>
                        <button
                            type="button"
                            onClick={() => {
                                setSelectedProductFilter(prod.id);
                                runFilter({ product_id: prod.id });
                            }}
                            className="font-extrabold text-slate-900 hover:text-emerald-700 text-sm text-left cursor-pointer bg-transparent border-none p-0"
                            title="Click to filter Stock Card for this item"
                        >
                            {prod.brand_name}
                        </button>
                        <div className="text-[11px] text-slate-500">
                            SKU: <span className="font-mono">{prod.sku}</span>
                            {prod.dosage_strength && <span> • {prod.dosage_strength}</span>}
                        </div>
                    </div>
                );
            },
        },
        {
            title: 'Transaction Type',
            dataIndex: 'movement_type',
            key: 'movement_type',
            render: (type: StockMovement['movement_type']) => renderMovementTag(type),
        },
        {
            title: 'Mode / Batch',
            key: 'batch',
            render: (_: any, record: StockMovement) => {
                if (record.batch) {
                    return (
                        <div>
                            <Tag color="gold" className="font-mono text-[10px] font-bold m-0">
                                FEFO: {record.batch.batch_number}
                            </Tag>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                                Exp: {String(record.batch.expiry_date).slice(0, 10)}
                            </div>
                        </div>
                    );
                }

                return (
                    <Tag color="default" className="text-[10px] font-semibold text-slate-600 m-0">
                        Simple Stock
                    </Tag>
                );
            },
        },
        {
            title: 'Qty & Change',
            key: 'change',
            align: 'right',
            render: (_: any, record: StockMovement) => {
                const baseDelta = Number(record.quantity_in_base_units);
                const isPositive = baseDelta > 0;
                const baseCode = record.product?.base_unit?.unit_of_measure?.short_code || record.unit_of_measure?.short_code || 'pcs';
                const uomName = record.unit_of_measure?.short_code || baseCode;

                return (
                    <div className="text-right">
                        <span
                            className={`font-mono font-extrabold text-sm ${
                                isPositive ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                        >
                            {isPositive ? `+${baseDelta}` : baseDelta} {baseCode}
                        </span>
                        <div className="text-[11px] text-slate-400 font-mono">
                            ({Number(record.quantity)} {uomName})
                        </div>
                    </div>
                );
            },
        },
        {
            title: 'Balance (Before → After)',
            key: 'balance',
            align: 'right',
            render: (_: any, record: StockMovement) => {
                const baseCode = record.product?.base_unit?.unit_of_measure?.short_code || 'pcs';
                return (
                    <div className="font-mono text-xs text-right">
                        <span className="text-slate-500">{Number(record.balance_before)}</span>
                        <span className="text-slate-400 mx-1.5">→</span>
                        <span className="font-extrabold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                            {Number(record.balance_after)} {baseCode}
                        </span>
                    </div>
                );
            },
        },
        {
            title: 'Staff & Remarks',
            key: 'notes',
            render: (_: any, record: StockMovement) => (
                <div className="max-w-xs">
                    <div className="text-xs text-slate-700 truncate" title={record.notes || ''}>
                        {record.notes || '—'}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                        By: <span className="font-semibold text-slate-600">{record.user?.name || 'System'}</span>
                    </div>
                </div>
            ),
        },
    ];

    return (
        <AdminLayout
            breadcrumbs={[
                {
                    title: 'Stock In/Out & Ledger',
                    href: '/admin/inventory-adjustments',
                },
            ]}
        >
            <Head title="Stock In/Out & Inventory Ledger - SAM PHARMA" />

            <div className="space-y-5">
                {/* PAGE HEADER */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
                    <div>
                        <div className="flex items-center gap-2 mb-1">
                            <Tag color="lime" className="font-bold text-[10px] uppercase m-0">
                                Groceries Stock Adjustment & Unified Stock Card
                            </Tag>
                            <span className="text-xs text-slate-400 font-semibold">
                                FEFO Protected
                            </span>
                        </div>
                        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 m-0">
                            Stock In / Stock Out & Movement Ledger
                        </h1>
                        <p className="text-slate-500 text-xs sm:text-sm mt-0.5 m-0">
                            Record validated Stock-In, Stock-Out, and Shelf Count transactions for non-FEFO groceries & supplies, and audit the complete Stock Card across all items.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            icon={<CheckSquareOutlined />}
                            size="large"
                            onClick={() => openAdjustmentModal('physical_count')}
                            className="bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200 font-bold rounded-xl h-11 px-4"
                        >
                            Physical Count
                        </Button>
                        <Button
                            icon={<MinusCircleOutlined />}
                            size="large"
                            onClick={() => openAdjustmentModal('adjustment_out')}
                            className="bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 font-bold rounded-xl h-11 px-4"
                        >
                            − Stock Out
                        </Button>
                        <Button
                            type="primary"
                            icon={<PlusCircleOutlined />}
                            size="large"
                            onClick={() => openAdjustmentModal('purchase_receiving')}
                            className="bg-emerald-600 hover:bg-emerald-700 font-bold border-none rounded-xl h-11 px-5 shadow-sm"
                        >
                            + Stock In
                        </Button>
                    </div>
                </div>

                {/* KPI ROW */}
                <Row gutter={[14, 14]}>
                    <Col xs={24} sm={12} lg={6}>
                        <Card className="rounded-2xl border-slate-200 shadow-2xs">
                            <Statistic
                                title={<span className="text-xs font-bold text-slate-500 uppercase">Stock-In Today</span>}
                                value={metrics.stockInToday}
                                prefix={<ArrowUpOutlined className="text-emerald-600 mr-1" />}
                                suffix={<span className="text-xs text-slate-400 font-normal">base units</span>}
                                valueStyle={{ fontWeight: 800, color: '#059669' }}
                            />
                        </Card>
                    </Col>
                    <Col xs={24} sm={12} lg={6}>
                        <Card className="rounded-2xl border-slate-200 shadow-2xs">
                            <Statistic
                                title={<span className="text-xs font-bold text-slate-500 uppercase">Adjustments / Write-Offs Today</span>}
                                value={metrics.adjustOutToday}
                                prefix={<ArrowDownOutlined className="text-rose-600 mr-1" />}
                                suffix={<span className="text-xs text-slate-400 font-normal">base units</span>}
                                valueStyle={{ fontWeight: 800, color: '#e11d48' }}
                            />
                        </Card>
                    </Col>
                    <Col xs={24} sm={12} lg={6}>
                        <Card className="rounded-2xl border-slate-200 shadow-2xs">
                            <Statistic
                                title={<span className="text-xs font-bold text-slate-500 uppercase">POS Dispensed Today</span>}
                                value={metrics.salesOutToday}
                                prefix={<ShoppingCartOutlined className="text-sky-600 mr-1" />}
                                suffix={<span className="text-xs text-slate-400 font-normal">base units</span>}
                                valueStyle={{ fontWeight: 800, color: '#0284c7' }}
                            />
                        </Card>
                    </Col>
                    <Col xs={24} sm={12} lg={6}>
                        <Card className="rounded-2xl border-slate-200 shadow-2xs">
                            <Statistic
                                title={<span className="text-xs font-bold text-slate-500 uppercase">Low Simple-Stock Items</span>}
                                value={metrics.lowSimpleStockCount}
                                prefix={<WarningOutlined className="text-amber-500 mr-1" />}
                                valueStyle={{
                                    fontWeight: 800,
                                    color: metrics.lowSimpleStockCount > 0 ? '#d97706' : '#0f172a',
                                }}
                            />
                        </Card>
                    </Col>
                </Row>

                {/* FOCUSED ITEM STOCK CARD BANNER (WHEN PRODUCT FILTER IS ACTIVE) */}
                {stockCardProduct && (
                    <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="h-11 w-11 rounded-xl bg-white border border-emerald-200 text-emerald-700 flex items-center justify-center text-lg shadow-2xs">
                                <FileDoneOutlined />
                            </div>
                            <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-bold uppercase text-emerald-700 tracking-wider">
                                        Item Stock Card:
                                    </span>
                                    <span className="font-extrabold text-slate-900 text-base">
                                        {stockCardProduct.brand_name}
                                    </span>
                                    <Tag color={stockCardProduct.track_batch_expiry ? 'gold' : 'cyan'} className="font-bold text-[10px] m-0">
                                        {stockCardProduct.track_batch_expiry ? 'FEFO Batch Tracked' : 'Simple Stock Mode'}
                                    </Tag>
                                </div>
                                <div className="text-xs text-slate-600 mt-0.5">
                                    SKU: <span className="font-mono font-semibold">{stockCardProduct.sku}</span> • Current Sellable Balance:{' '}
                                    <span className="font-mono font-extrabold text-emerald-800">
                                        {(stockCardProduct.total_stock ?? 0).toLocaleString()} {stockCardProduct.base_unit?.unit_of_measure?.short_code || 'pcs'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            {stockCardProduct.track_batch_expiry ? (
                                <Link href={`/admin/batches?product_id=${stockCardProduct.id}`}>
                                    <Button icon={<HistoryOutlined />} className="rounded-xl font-bold text-xs">
                                        Manage FEFO Batches →
                                    </Button>
                                </Link>
                            ) : (
                                <>
                                    <Button
                                        size="small"
                                        onClick={() => openAdjustmentModal('purchase_receiving', stockCardProduct.id)}
                                        className="bg-emerald-600 text-white border-none hover:bg-emerald-700 rounded-lg font-bold text-xs h-8 px-3"
                                    >
                                        + Stock In
                                    </Button>
                                    <Button
                                        size="small"
                                        onClick={() => openAdjustmentModal('adjustment_out', stockCardProduct.id)}
                                        className="bg-white border-rose-300 text-rose-700 hover:bg-rose-50 rounded-lg font-bold text-xs h-8 px-3"
                                    >
                                        − Stock Out
                                    </Button>
                                </>
                            )}
                            <Button
                                size="small"
                                onClick={() => {
                                    setSelectedProductFilter(null);
                                    runFilter({ product_id: null });
                                }}
                                className="rounded-lg text-xs h-8"
                            >
                                Show All Items
                            </Button>
                        </div>
                    </div>
                )}

                {/* TRACKING MODE SEGMENTED FILTER */}
                <div className="bg-white p-2 rounded-2xl border border-slate-200/90 shadow-xs">
                    <Segmented
                        size="large"
                        value={trackingModeFilter}
                        onChange={(val) => {
                            const mode = String(val);
                            setTrackingModeFilter(mode);
                            runFilter({ tracking_mode: mode });
                        }}
                        block
                        options={[
                            { label: 'All Ledger Transactions', value: 'all' },
                            { label: '🛒 Simple Stock Items (Groceries & Supplies)', value: 'simple' },
                            { label: '💊 FEFO Batch Items (Medicines & Perishables)', value: 'fefo' },
                        ]}
                    />
                </div>

                {/* FILTER BAR */}
                <Card className="rounded-2xl border-slate-200 shadow-xs" styles={{ body: { padding: '16px' } }}>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-3">
                            <Input
                                placeholder="Ref #, SKU, batch, or notes..."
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
                                showSearch
                                allowClear
                                placeholder="Select Item (Stock Card)..."
                                optionFilterProp="label"
                                value={selectedProductFilter ?? undefined}
                                onChange={(val) => {
                                    const nextVal = val ?? null;
                                    setSelectedProductFilter(nextVal);
                                    runFilter({ product_id: nextVal });
                                }}
                                className="w-full"
                                options={allProducts.map((p) => ({
                                    label: `${p.brand_name} (${p.sku})`,
                                    value: p.id,
                                }))}
                            />
                        </div>

                        <div className="sm:col-span-2">
                            <Select
                                value={movementTypeFilter}
                                onChange={(val) => {
                                    setMovementTypeFilter(val);
                                    runFilter({ movement_type: val });
                                }}
                                className="w-full"
                                options={[
                                    { label: 'All Movement Types', value: 'all' },
                                    { label: '+ Stock Receiving', value: 'purchase_receiving' },
                                    { label: '+ Adjustment In', value: 'adjustment_in' },
                                    { label: '+ Customer Return', value: 'return' },
                                    { label: '− POS Sale', value: 'sale' },
                                    { label: '− Stock Out', value: 'adjustment_out' },
                                    { label: '− Spoiled / Expired', value: 'waste_expired' },
                                ]}
                            />
                        </div>

                        <div className="sm:col-span-2 flex items-center gap-1.5">
                            <Input
                                type="date"
                                value={dateFrom}
                                onChange={(e) => setDateFrom(e.target.value)}
                                className="rounded-xl text-xs"
                                title="From date"
                            />
                            <Input
                                type="date"
                                value={dateTo}
                                onChange={(e) => setDateTo(e.target.value)}
                                className="rounded-xl text-xs"
                                title="To date"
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
                            <Tooltip title="Reset Filters">
                                <Button icon={<ReloadOutlined />} onClick={handleReset} className="rounded-xl" />
                            </Tooltip>
                        </div>
                    </div>
                </Card>

                {/* STOCK MOVEMENTS LEDGER TABLE */}
                <Card className="rounded-2xl border-slate-200 shadow-xs overflow-hidden" styles={{ body: { padding: 0 } }}>
                    <Table
                        columns={columns}
                        dataSource={movements}
                        rowKey="id"
                        locale={{
                            emptyText: (
                                <Empty description="No stock movement transactions match the current filter." />
                            ),
                        }}
                        pagination={{
                            pageSize: 15,
                            showTotal: (total) => `Showing ${total} stock movement record(s)`,
                        }}
                        className="pharmacy-table"
                    />
                </Card>
            </div>

            {/* RECORD STOCK IN / STOCK OUT / PHYSICAL COUNT MODAL */}
            <Modal
                title={
                    <div className="flex items-center gap-2 text-slate-900 font-bold text-base pb-2 border-b border-slate-100">
                        <SwapOutlined className="text-emerald-600" />
                        <span>Record Stock Transaction (Simple-Stock Items)</span>
                    </div>
                }
                open={isModalOpen}
                onCancel={() => setIsModalOpen(false)}
                footer={null}
                width={620}
                className="rounded-2xl"
                destroyOnClose
            >
                <div className="my-2.5 p-2.5 bg-amber-50/70 border border-amber-200 rounded-xl flex items-center justify-between gap-2 text-xs text-amber-900">
                    <div className="flex items-center gap-2">
                        <MedicineBoxOutlined className="text-amber-600" />
                        <span>
                            Medicines & perishable FEFO goods are managed via{' '}
                            <strong>Batches & Expiry (FEFO)</strong> so lot expiration order stays protected.
                        </span>
                    </div>
                    <Link href="/admin/batches" className="font-bold text-amber-800 hover:underline whitespace-nowrap">
                        Go to FEFO →
                    </Link>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4 pt-1">
                    {/* TRANSACTION TYPE */}
                    <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1">
                            Transaction Type *
                        </label>
                        <Select
                            size="large"
                            value={data.transaction_mode}
                            onChange={(val: TransactionMode) => {
                                const defaultNote =
                                    MODE_OPTIONS.find((m) => m.value === val)?.presetReasons[0] || '';
                                setData((prev) => ({
                                    ...prev,
                                    transaction_mode: val,
                                    quantity:
                                        val === 'physical_count'
                                            ? Number(selectedModalProduct?.total_stock ?? 0)
                                            : 1,
                                    notes: defaultNote,
                                }));
                            }}
                            className="w-full"
                            options={MODE_OPTIONS.map((m) => ({
                                label: m.label,
                                value: m.value,
                            }))}
                        />
                    </div>

                    {/* PRODUCT SELECTOR */}
                    <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1">
                            Select Grocery / Simple-Stock Item *
                        </label>
                        <Select
                            showSearch
                            size="large"
                            placeholder="Search item name or SKU..."
                            optionFilterProp="label"
                            value={data.product_id ?? undefined}
                            onChange={(prodId: number) => {
                                const found = adjustableProducts.find((p) => p.id === prodId);
                                const nextUom =
                                    found?.base_unit?.unit_of_measure_id ||
                                    found?.units?.[0]?.unit_of_measure_id ||
                                    null;
                                setData((prev) => ({
                                    ...prev,
                                    product_id: prodId,
                                    unit_of_measure_id: nextUom,
                                    quantity:
                                        prev.transaction_mode === 'physical_count'
                                            ? Number(found?.total_stock ?? 0)
                                            : prev.quantity,
                                }));
                            }}
                            className="w-full"
                            options={adjustableProducts.map((p) => ({
                                label: `${p.brand_name}${p.dosage_strength ? ` (${p.dosage_strength})` : ''} — [${p.sku}] • Current: ${p.total_stock ?? 0} ${p.base_unit?.unit_of_measure?.short_code || 'pcs'}`,
                                value: p.id,
                            }))}
                        />
                        {errors.product_id && (
                            <span className="text-xs text-red-600 mt-1 block">{errors.product_id}</span>
                        )}
                    </div>

                    {/* UNIT OF MEASURE & QUANTITY */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs font-bold text-slate-700 block mb-1">
                                Packaging Unit *
                            </label>
                            <Select
                                size="large"
                                value={data.unit_of_measure_id ?? undefined}
                                onChange={(val) => setData('unit_of_measure_id', val)}
                                className="w-full"
                                options={(selectedModalProduct?.units || []).map((u) => ({
                                    label: `${u.unit_of_measure?.name || 'Unit'} (${
                                        u.conversion_factor > 1
                                            ? `×${u.conversion_factor} base units`
                                            : 'Base unit'
                                    })`,
                                    value: u.unit_of_measure_id,
                                }))}
                            />
                        </div>

                        <div>
                            <label className="text-xs font-bold text-slate-700 block mb-1">
                                {data.transaction_mode === 'physical_count'
                                    ? 'Actual Counted Quantity *'
                                    : 'Quantity *'}
                            </label>
                            <InputNumber
                                size="large"
                                min={data.transaction_mode === 'physical_count' ? 0 : 1}
                                precision={0}
                                value={data.quantity}
                                onChange={(val) => setData('quantity', Number(val ?? 0))}
                                style={{ width: '100%' }}
                                className="w-full font-mono font-bold"
                            />
                            {errors.quantity && (
                                <span className="text-xs text-red-600 mt-1 block">{errors.quantity}</span>
                            )}
                        </div>
                    </div>

                    {/* LIVE BALANCE IMPACT PREVIEW */}
                    {selectedModalProduct && (
                        <div
                            className={`p-3.5 rounded-xl border flex items-center justify-between ${
                                preview.isInvalidNegative
                                    ? 'bg-red-50 border-red-300'
                                    : preview.delta > 0
                                    ? 'bg-emerald-50/70 border-emerald-200'
                                    : preview.delta < 0
                                    ? 'bg-amber-50/70 border-amber-200'
                                    : 'bg-slate-50 border-slate-200'
                            }`}
                        >
                            <div>
                                <span className="text-[11px] font-bold uppercase text-slate-500 block">
                                    Stock Card Balance Preview
                                </span>
                                <div className="font-mono text-sm mt-0.5">
                                    <span className="text-slate-600">Before: <strong>{preview.currentBase}</strong></span>
                                    <span className="mx-2 text-slate-400">|</span>
                                    <span
                                        className={`font-bold ${
                                            preview.delta > 0
                                                ? 'text-emerald-700'
                                                : preview.delta < 0
                                                ? 'text-rose-600'
                                                : 'text-slate-600'
                                        }`}
                                    >
                                        Change: {preview.delta > 0 ? `+${preview.delta}` : preview.delta} {preview.baseShort}
                                    </span>
                                </div>
                            </div>

                            <div className="text-right">
                                <span className="text-[11px] font-bold uppercase text-slate-500 block">
                                    Resulting Stock
                                </span>
                                <span
                                    className={`font-mono text-xl font-extrabold ${
                                        preview.isInvalidNegative ? 'text-red-600' : 'text-slate-900'
                                    }`}
                                >
                                    {preview.nextBalance} {preview.baseShort}
                                </span>
                            </div>
                        </div>
                    )}

                    {/* SUPPLIER / DR REF & NOTES */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-1">
                            <label className="text-xs font-bold text-slate-700 block mb-1">
                                DR / Invoice Ref (Optional)
                            </label>
                            <Input
                                placeholder="e.g. DR-2026-881"
                                value={data.reference_note}
                                onChange={(e) => setData('reference_note', e.target.value)}
                                className="rounded-xl font-mono text-xs"
                            />
                        </div>

                        <div className="sm:col-span-2">
                            <label className="text-xs font-bold text-slate-700 block mb-1">
                                Reason / Transaction Notes *
                            </label>
                            <Input
                                placeholder="Enter reason for stock movement..."
                                value={data.notes}
                                onChange={(e) => setData('notes', e.target.value)}
                                status={errors.notes ? 'error' : ''}
                                className="rounded-xl"
                                required
                            />
                            {errors.notes && (
                                <span className="text-xs text-red-600 mt-1 block">{errors.notes}</span>
                            )}
                        </div>
                    </div>

                    {/* QUICK REASON CHIPS */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] text-slate-400 font-semibold">Quick Reasons:</span>
                        {activeModeMeta.presetReasons.map((reason) => (
                            <button
                                key={reason}
                                type="button"
                                onClick={() => setData('notes', reason)}
                                className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-slate-200 transition-colors cursor-pointer"
                            >
                                {reason}
                            </button>
                        ))}
                    </div>

                    {/* ACTIONS */}
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                        <Button size="large" onClick={() => setIsModalOpen(false)} className="rounded-xl">
                            Cancel
                        </Button>
                        <Button
                            type="primary"
                            htmlType="submit"
                            size="large"
                            disabled={preview.isInvalidNegative || !data.product_id}
                            loading={processing}
                            className="bg-emerald-600 hover:bg-emerald-700 border-none font-bold rounded-xl px-6 shadow-sm"
                        >
                            Confirm & Post to Ledger
                        </Button>
                    </div>
                </form>
            </Modal>
        </AdminLayout>
    );
}
