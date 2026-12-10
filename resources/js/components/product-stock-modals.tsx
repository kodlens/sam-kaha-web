import React, { useEffect, useMemo, useState } from 'react';
import { router } from '@inertiajs/react';
import { Alert, Empty, Input, InputNumber, Modal, Radio, Select, Spin, Switch, Tag, message } from 'antd';
import {
    ExperimentOutlined,
    InboxOutlined,
    SwapOutlined,
} from '@ant-design/icons';
import type { Product, ProductUnit } from '@/types/pharmacy';

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const todayIso = (): string => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Preview of the server's auto lot format: LOT-{YYYY}-{NNN}. */
export const autoLotPreview = (): string => `LOT-${new Date().getFullYear()}-###`;

const baseCode = (product: Product) =>
    product.base_unit?.unit_of_measure?.short_code || 'pcs';

const sortedUnits = (product: Product): ProductUnit[] =>
    [...(product.units ?? [])].sort(
        (a, b) => Number(a.conversion_factor || 1) - Number(b.conversion_factor || 1),
    );

/** Cost of ONE base unit, derived from the base unit (or the smallest unit). */
const baseUnitCost = (product: Product): number => {
    const units = sortedUnits(product);
    const base = units.find((u) => u.is_base_unit) ?? units[0];
    if (!base || base.cost == null) return 0;
    const factor = Math.max(1, Number(base.conversion_factor || 1));
    return Math.round((Number(base.cost) / factor) * 100) / 100;
};

const firstError = (errors: Record<string, string>) =>
    Object.values(errors)[0] || 'Something went wrong. Please check the form.';

const Label: React.FC<{ children: React.ReactNode; required?: boolean }> = ({ children, required }) => (
    <label className="block text-xs font-bold text-slate-700 mb-1">
        {children} {required && <span className="text-red-500">*</span>}
    </label>
);

const ProductHeader: React.FC<{ product: Product }> = ({ product }) => (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-slate-900 text-sm truncate">
                {product.brand_name}
                {product.dosage_strength ? ` ${product.dosage_strength}` : ''}
            </span>
            <Tag color={product.track_batch_expiry ? 'gold' : 'default'} className="m-0 text-[10px] font-semibold">
                {product.track_batch_expiry ? 'FEFO Batch' : 'Simple Stock'}
            </Tag>
        </div>
        {product.generic_name && <div className="text-emerald-700 font-semibold">{product.generic_name}</div>}
        <div className="flex items-center justify-between mt-1 text-slate-500">
            <span>
                SKU: <span className="font-mono text-slate-700">{product.sku}</span>
            </span>
            <span>
                Current stock:{' '}
                <span className="font-mono font-bold text-slate-900">
                    {(product.total_stock ?? 0).toLocaleString()} {baseCode(product)}
                </span>
            </span>
        </div>
    </div>
);

/** Quantity entry in any packaging unit; reports the base-unit equivalent. */
const UnitQuantityInput: React.FC<{
    product: Product;
    unitId: number | null;
    qty: number | null;
    onUnitChange: (id: number) => void;
    onQtyChange: (qty: number | null) => void;
    min?: number;
}> = ({ product, unitId, qty, onUnitChange, onQtyChange, min = 1 }) => {
    const units = sortedUnits(product);
    const selected = units.find((u) => u.unit_of_measure_id === unitId);
    const factor = Math.max(1, Number(selected?.conversion_factor || 1));

    return (
        <div>
            <div className="flex items-center gap-2">
                <InputNumber
                    min={min}
                    precision={0}
                    value={qty ?? undefined}
                    onChange={(v) => onQtyChange(v === null ? null : Number(v))}
                    size="large"
                    className="flex-1 font-mono font-bold"
                    autoFocus
                />
                <Select
                    size="large"
                    value={unitId ?? undefined}
                    onChange={onUnitChange}
                    className="w-44"
                    options={units.map((u) => ({
                        value: u.unit_of_measure_id,
                        label: `${u.unit_of_measure?.name || 'Unit'}${
                            Number(u.conversion_factor) > 1 ? ` (×${u.conversion_factor})` : ''
                        }`,
                    }))}
                />
            </div>
            {factor > 1 && qty != null && qty > 0 && (
                <p className="text-[11px] text-slate-500 mt-1 m-0">
                    = <span className="font-mono font-bold text-slate-800">{(qty * factor).toLocaleString()}</span>{' '}
                    {baseCode(product)} (base units)
                </p>
            )}
        </div>
    );
};

/* -------------------------------------------------------------------------- */
/* 1. Receive Batch (FEFO / medicines)                                         */
/* -------------------------------------------------------------------------- */

export const ReceiveBatchModal: React.FC<{ product: Product | null; onClose: () => void }> = ({
    product,
    onClose,
}) => {
    const [batchNumber, setBatchNumber] = useState('');
    const [autoLot, setAutoLot] = useState(true);
    const [expiryDate, setExpiryDate] = useState('');
    const [mfgDate, setMfgDate] = useState('');
    const [unitId, setUnitId] = useState<number | null>(null);
    const [qty, setQty] = useState<number | null>(null);
    const [unitCost, setUnitCost] = useState<number | null>(null);
    const [supplier, setSupplier] = useState('');
    const [invoiceNo, setInvoiceNo] = useState('');
    const [notes, setNotes] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!product) return;
        const units = sortedUnits(product);
        const base = units.find((u) => u.is_base_unit) ?? units[0];
        setBatchNumber('');
        setAutoLot(true);
        setExpiryDate('');
        setMfgDate('');
        setUnitId(base?.unit_of_measure_id ?? null);
        setQty(null);
        setUnitCost(baseUnitCost(product));
        setSupplier('');
        setInvoiceNo('');
        setNotes('');
        setErrors({});
    }, [product]);

    if (!product) return null;

    const selectedUnit = sortedUnits(product).find((u) => u.unit_of_measure_id === unitId);
    const factor = Math.max(1, Number(selectedUnit?.conversion_factor || 1));
    const baseQty = qty ? qty * factor : 0;

    const handleSave = () => {
        setSaving(true);
        router.post(
            '/admin/batches',
            {
                product_id: product.id,
                // Blank = server auto-generates LOT-{YYYY}-{NNN}
                batch_number: autoLot ? '' : batchNumber.trim(),
                expiry_date: expiryDate,
                manufacturing_date: mfgDate || null,
                received_date: todayIso(),
                quantity_received: baseQty,
                unit_cost: unitCost ?? 0,
                supplier_name: supplier.trim() || null,
                supplier_invoice_no: invoiceNo.trim() || null,
                notes: notes.trim() || null,
            },
            {
                preserveScroll: true,
                onSuccess: (page) => {
                    // Server flash includes the final (possibly auto-generated) lot number.
                    const flash = (page.props as { flash?: { success?: string } }).flash;
                    message.success(
                        flash?.success ||
                            `Received ${baseQty.toLocaleString()} ${baseCode(product)} for '${product.brand_name}'.`,
                    );
                    onClose();
                },
                onError: (err) => {
                    setErrors(err as Record<string, string>);
                    message.error(firstError(err as Record<string, string>));
                },
                onFinish: () => setSaving(false),
            },
        );
    };

    //button enable/disable for New batch
    const receiveDisabled = (!autoLot && !batchNumber.trim()) || !expiryDate || !baseQty;


    return (
        <Modal
            open
            onCancel={onClose}
            onOk={handleSave}
            confirmLoading={saving}
            okText="Receive Batch"
            okButtonProps={{
                disabled: receiveDisabled,
                className: receiveDisabled
                    ? 'bg-slate-200 text-slate-400 font-bold cursor-not-allowed'
                    : 'bg-amber-600 hover:bg-amber-500 font-bold text-white',
            }}

            width={560}
            destroyOnHidden
            title={
                <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                    <ExperimentOutlined className="text-amber-600" />
                    <span>Receive New Batch & Expiry</span>
                </div>
            }
        >
            <div className="space-y-3.5 py-2">
                <ProductHeader product={product} />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-bold text-slate-700">
                                Batch / Lot Number {!autoLot && <span className="text-red-500">*</span>}
                            </label>
                            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                                Auto
                                <Switch
                                    size="small"
                                    checked={autoLot}
                                    onChange={(checked) => {
                                        setAutoLot(checked);
                                        if (checked) setBatchNumber('');
                                    }}
                                />
                            </span>
                        </div>
                        <Input
                            value={autoLot ? '' : batchNumber}
                            onChange={(e) => setBatchNumber(e.target.value.toUpperCase())}
                            placeholder={autoLot ? autoLotPreview() : 'Type the supplier lot no.'}
                            disabled={autoLot}
                            status={errors.batch_number ? 'error' : ''}
                            className="font-mono"
                        />
                        {errors.batch_number ? (
                            <p className="text-xs text-red-600 m-0 mt-1">{errors.batch_number}</p>
                        ) : (
                            <p className="text-[11px] text-slate-400 m-0 mt-1">
                                {autoLot
                                    ? 'Generated on save. Turn off Auto to enter the lot no. printed on the box.'
                                    : 'Enter the lot number printed on the box.'}
                            </p>
                        )}
                    </div>
                    <div>
                        <Label required>Expiry Date</Label>
                        <Input
                            type="date"
                            value={expiryDate}
                            min={todayIso()}
                            onChange={(e) => setExpiryDate(e.target.value)}
                            status={errors.expiry_date ? 'error' : ''}
                        />
                        {errors.expiry_date && <p className="text-xs text-red-600 m-0 mt-1">{errors.expiry_date}</p>}
                    </div>
                </div>

                <div>
                    <Label required>Quantity Received</Label>
                    <UnitQuantityInput
                        product={product}
                        unitId={unitId}
                        qty={qty}
                        onUnitChange={setUnitId}
                        onQtyChange={setQty}
                    />
                    {errors.quantity_received && (
                        <p className="text-xs text-red-600 m-0 mt-1">{errors.quantity_received}</p>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <Label required>Unit Cost (per {baseCode(product)})</Label>
                        <InputNumber
                            min={0}
                            precision={2}
                            prefix="₱"
                            value={unitCost ?? undefined}
                            onChange={(v) => setUnitCost(v === null ? null : Number(v))}
                            className="w-full font-mono"
                            status={errors.unit_cost ? 'error' : ''}
                        />
                    </div>
                    <div>
                        <Label>Manufacturing Date</Label>
                        <Input type="date" value={mfgDate} max={todayIso()} onChange={(e) => setMfgDate(e.target.value)} />
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <Label>Supplier</Label>
                        <Input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="e.g. Zuellig Pharma" />
                    </div>
                    <div>
                        <Label>Supplier Invoice / DR No.</Label>
                        <Input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} placeholder="e.g. DR-004512" />
                    </div>
                </div>

                <div>
                    <Label>Notes</Label>
                    <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" maxLength={500} />
                </div>
            </div>
        </Modal>
    );
};

/* -------------------------------------------------------------------------- */
/* 2. Adjust Batch (FEFO / medicines)                                          */
/* -------------------------------------------------------------------------- */

interface BatchRow {
    id: number;
    batch_number: string;
    expiry_date: string;
    quantity_received: number;
    quantity_remaining: number;
    unit_cost: number | string;
    status: string;
    supplier_name?: string | null;
}

const BATCH_STATUS_COLOR: Record<string, string> = {
    active: 'green',
    near_expiry: 'orange',
    expired: 'red',
    quarantined: 'purple',
    depleted: 'default',
};

const BATCH_REASONS = [
    'Physical count correction',
    'Damaged / broken',
    'Expired — pulled out',
    'Returned to supplier',
    'Lost / shrinkage',
    'Found extra stock',
];

export const AdjustBatchModal: React.FC<{ product: Product | null; onClose: () => void }> = ({
    product,
    onClose,
}) => {
    const [batches, setBatches] = useState<BatchRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [batchId, setBatchId] = useState<number | null>(null);
    const [newQty, setNewQty] = useState<number | null>(null);
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!product) return;
        setBatches([]);
        setBatchId(null);
        setNewQty(null);
        setReason('');
        setLoading(true);
        fetch(`/admin/products/${product.id}/batches`, {
            credentials: 'same-origin',
            headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        })
            .then((r) => r.json())
            .then((json) => {
                const rows: BatchRow[] = Array.isArray(json.batches) ? json.batches : [];
                setBatches(rows);
                if (rows.length === 1) {
                    setBatchId(rows[0].id);
                    setNewQty(Number(rows[0].quantity_remaining));
                }
            })
            .catch(() => message.error('Failed to load batches.'))
            .finally(() => setLoading(false));
    }, [product]);

    const selected = useMemo(() => batches.find((b) => b.id === batchId) ?? null, [batches, batchId]);

    if (!product) return null;

    const diff = selected && newQty != null ? newQty - Number(selected.quantity_remaining) : 0;

    const handleSave = () => {
        if (!selected || newQty == null) return;
        setSaving(true);
        router.post(
            `/admin/batches/${selected.id}/adjust`,
            { quantity_remaining: newQty, reason: reason.trim() },
            {
                preserveScroll: true,
                onSuccess: () => {
                    message.success(
                        `Batch ${selected.batch_number} adjusted (${diff > 0 ? '+' : ''}${diff} ${baseCode(product)}).`,
                    );
                    onClose();
                },
                onError: (err) => message.error(firstError(err as Record<string, string>)),
                onFinish: () => setSaving(false),
            },
        );
    };

    return (
        <Modal
            open
            onCancel={onClose}
            onOk={handleSave}
            confirmLoading={saving}
            okText="Save Adjustment"
            okButtonProps={{
                className: 'bg-emerald-600 hover:bg-emerald-500 font-bold',
                disabled: !selected || newQty == null || diff === 0 || !reason.trim(),
            }}
            width={600}
            destroyOnHidden
            title={
                <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                    <SwapOutlined className="text-emerald-600" />
                    <span>Adjust Batch Stock</span>
                </div>
            }
        >
            <div className="space-y-3.5 py-2">
                <ProductHeader product={product} />

                <div>
                    <Label required>Select Batch</Label>
                    <Spin spinning={loading}>
                        {batches.length === 0 && !loading ? (
                            <Empty
                                image={Empty.PRESENTED_IMAGE_SIMPLE}
                                description="No batches with remaining stock. Use Receive Batch first."
                            />
                        ) : (
                            <Radio.Group
                                value={batchId}
                                onChange={(e) => {
                                    const row = batches.find((b) => b.id === e.target.value);
                                    setBatchId(e.target.value);
                                    setNewQty(row ? Number(row.quantity_remaining) : null);
                                }}
                                className="w-full"
                            >
                                <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-1">
                                    {batches.map((b) => (
                                        <Radio
                                            key={b.id}
                                            value={b.id}
                                            className="w-full m-0 rounded-lg border border-slate-200 px-2.5 py-1.5 hover:border-emerald-400"
                                        >
                                            <div className="flex items-center justify-between gap-3 text-xs w-full">
                                                <span className="font-mono font-bold text-slate-900">{b.batch_number}</span>
                                                <span className="text-slate-500">Exp {b.expiry_date?.slice(0, 10)}</span>
                                                <span className="font-mono font-bold">
                                                    {Number(b.quantity_remaining).toLocaleString()} {baseCode(product)}
                                                </span>
                                                <Tag
                                                    color={BATCH_STATUS_COLOR[b.status] || 'default'}
                                                    className="m-0 text-[10px] uppercase"
                                                >
                                                    {b.status.replace('_', ' ')}
                                                </Tag>
                                            </div>
                                        </Radio>
                                    ))}
                                </div>
                            </Radio.Group>
                        )}
                    </Spin>
                </div>

                {selected && (
                    <>
                        <div>
                            <Label required>New Remaining Quantity ({baseCode(product)})</Label>
                            <InputNumber
                                min={0}
                                precision={0}
                                value={newQty ?? undefined}
                                onChange={(v) => setNewQty(v === null ? null : Number(v))}
                                size="large"
                                className="w-full font-mono font-bold"
                            />
                            <p className="text-[11px] m-0 mt-1 text-slate-500">
                                Currently {Number(selected.quantity_remaining).toLocaleString()} {baseCode(product)}.{' '}
                                {diff !== 0 && (
                                    <span className={`font-bold ${diff > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                                        Change: {diff > 0 ? '+' : ''}
                                        {diff.toLocaleString()} {baseCode(product)}
                                    </span>
                                )}
                            </p>
                        </div>

                        <div>
                            <Label required>Reason</Label>
                            <Input
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                placeholder="Why is the count changing?"
                                maxLength={255}
                            />
                            <div className="flex flex-wrap gap-1 mt-1.5">
                                {BATCH_REASONS.map((r) => (
                                    <button
                                        key={r}
                                        type="button"
                                        onClick={() => setReason(r)}
                                        className="text-[11px] px-2 py-0.5 rounded bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 cursor-pointer"
                                    >
                                        {r}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </>
                )}
            </div>
        </Modal>
    );
};

/* -------------------------------------------------------------------------- */
/* 3. Stock In / Out (simple-stock: groceries & supplies)                      */
/* -------------------------------------------------------------------------- */

type StockMode =
    | 'purchase_receiving'
    | 'return'
    | 'adjustment_in'
    | 'adjustment_out'
    | 'waste_expired'
    | 'physical_count';

const STOCK_MODES: { value: StockMode; label: string; direction: 'in' | 'out' | 'set'; hint: string }[] = [
    { value: 'purchase_receiving', label: 'Receive Delivery', direction: 'in', hint: 'New stock from supplier' },
    { value: 'return', label: 'Customer Return', direction: 'in', hint: 'Item returned to shelf' },
    { value: 'adjustment_in', label: 'Adjust In (+)', direction: 'in', hint: 'Found extra / correction' },
    { value: 'adjustment_out', label: 'Adjust Out (−)', direction: 'out', hint: 'Lost / correction' },
    { value: 'waste_expired', label: 'Damaged / Expired', direction: 'out', hint: 'Write-off' },
    { value: 'physical_count', label: 'Physical Count', direction: 'set', hint: 'Set exact shelf count' },
];

export const StockInOutModal: React.FC<{
    product: Product | null;
    initialMode?: StockMode;
    onClose: () => void;
}> = ({ product, initialMode = 'purchase_receiving', onClose }) => {
    const [mode, setMode] = useState<StockMode>(initialMode);
    const [unitId, setUnitId] = useState<number | null>(null);
    const [qty, setQty] = useState<number | null>(null);
    const [reference, setReference] = useState('');
    const [notes, setNotes] = useState('');
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!product) return;
        const units = sortedUnits(product);
        const base = units.find((u) => u.is_base_unit) ?? units[0];
        setMode(initialMode);
        setUnitId(base?.unit_of_measure_id ?? null);
        setQty(initialMode === 'physical_count' ? (product.total_stock ?? 0) : null);
        setReference('');
        setNotes('');
        setErrors({});
    }, [product, initialMode]);

    if (!product) return null;

    const modeInfo = STOCK_MODES.find((m) => m.value === mode)!;
    const selectedUnit = sortedUnits(product).find((u) => u.unit_of_measure_id === unitId);
    const factor = Math.max(1, Number(selectedUnit?.conversion_factor || 1));
    const current = product.total_stock ?? 0;
    const delta = qty == null ? 0 : modeInfo.direction === 'set' ? qty * factor - current : qty * factor;
    const after =
        modeInfo.direction === 'in' ? current + delta : modeInfo.direction === 'out' ? current - delta : current + delta;

    const handleSave = () => {
        setSaving(true);
        router.post(
            '/admin/inventory-adjustments',
            {
                product_id: product.id,
                transaction_mode: mode,
                unit_of_measure_id: unitId,
                quantity: qty ?? 0,
                reference_note: reference.trim() || null,
                notes: notes.trim() || modeInfo.label,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    message.success(`${modeInfo.label} saved for '${product.brand_name}'.`);
                    onClose();
                },
                onError: (err) => {
                    setErrors(err as Record<string, string>);
                    message.error(firstError(err as Record<string, string>));
                },
                onFinish: () => setSaving(false),
            },
        );
    };

    const qtyInvalid = qty == null || (mode !== 'physical_count' && qty < 1);

    return (
        <Modal
            open
            onCancel={onClose}
            onOk={handleSave}
            confirmLoading={saving}
            okText="Save"
            okButtonProps={{
                className: 'bg-emerald-600 hover:bg-emerald-500 font-bold',
                disabled: qtyInvalid || !unitId || after < 0,
            }}
            width={600}
            destroyOnHidden
            title={
                <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                    <InboxOutlined className="text-emerald-600" />
                    <span>Stock In / Out</span>
                </div>
            }
        >
            <div className="space-y-3.5 py-2">
                <ProductHeader product={product} />

                <div>
                    <Label required>Transaction Type</Label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {STOCK_MODES.map((m) => (
                            <button
                                key={m.value}
                                type="button"
                                onClick={() => {
                                    setMode(m.value);
                                    if (m.value === 'physical_count') {
                                        const units = sortedUnits(product);
                                        const base = units.find((u) => u.is_base_unit) ?? units[0];
                                        setUnitId(base?.unit_of_measure_id ?? null);
                                        setQty(current);
                                    } else if (mode === 'physical_count') {
                                        setQty(null);
                                    }
                                }}
                                className={`text-left rounded-lg border px-2.5 py-1.5 cursor-pointer transition-colors ${
                                    mode === m.value
                                        ? m.direction === 'out'
                                            ? 'border-red-400 bg-red-50'
                                            : m.direction === 'set'
                                              ? 'border-blue-400 bg-blue-50'
                                              : 'border-emerald-500 bg-emerald-50'
                                        : 'border-slate-200 bg-white hover:border-slate-400'
                                }`}
                            >
                                <div className="text-xs font-bold text-slate-800">{m.label}</div>
                                <div className="text-[10.5px] text-slate-500">{m.hint}</div>
                            </button>
                        ))}
                    </div>
                </div>

                <div>
                    <Label required>{mode === 'physical_count' ? 'Actual Count on Shelf' : 'Quantity'}</Label>
                    <UnitQuantityInput
                        product={product}
                        unitId={unitId}
                        qty={qty}
                        onUnitChange={setUnitId}
                        onQtyChange={setQty}
                        min={mode === 'physical_count' ? 0 : 1}
                    />
                    {(errors.quantity || errors.product_id || errors.unit_of_measure_id) && (
                        <p className="text-xs text-red-600 m-0 mt-1">
                            {errors.quantity || errors.product_id || errors.unit_of_measure_id}
                        </p>
                    )}
                </div>

                {qty != null && !qtyInvalid && (
                    <Alert
                        type={after < 0 ? 'error' : 'info'}
                        showIcon
                        message={
                            <span className="text-xs">
                                Stock will change from{' '}
                                <span className="font-mono font-bold">{current.toLocaleString()}</span> to{' '}
                                <span className="font-mono font-bold">{after.toLocaleString()}</span> {baseCode(product)}
                                {after < 0 && ' — not enough stock.'}
                            </span>
                        }
                    />
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <Label>Reference (DR / Invoice No.)</Label>
                        <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} placeholder="Optional" />
                    </div>
                    <div>
                        <Label>Notes</Label>
                        <Input
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            maxLength={500}
                            placeholder={modeInfo.hint}
                            status={errors.notes ? 'error' : ''}
                        />
                    </div>
                </div>
            </div>
        </Modal>
    );
};
