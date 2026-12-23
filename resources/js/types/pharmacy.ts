export type UnitOfMeasure = {
    id: number;
    name: string; // e.g. 'Box', 'Strip', 'Piece', 'Bottle', 'Bar', 'Can'
    short_code: string; // e.g. 'box', 'strp', 'pc', 'btl', 'bar', 'can'
    category?: string | null;
    description?: string | null;
    is_active: boolean;
    created_at?: string;
    updated_at?: string;
};

export type ProductType = 'medicine' | 'grocery' | 'medical_supply';

export type Category = {
    id: number;
    name: string;
    slug: string;
    department: ProductType;
    color: string;
    description?: string | null;
    sort_order: number;
    is_active: boolean;
    products_count?: number;
    created_at?: string;
    updated_at?: string;
};

export type Location = {
    id: number;
    name: string;
    description?: string | null;
    sort_order: number;
    is_active: boolean;
    products_count?: number;
    created_at?: string;
    updated_at?: string;
};

export type DrugClassification = 'otc' | 'prescription' | 'dangerous_drug' | 'general';

export type ProductUnit = {
    id?: number;
    product_id?: number;
    unit_of_measure_id: number;
    conversion_factor: number;
    price: number | string;
    cost?: number | string | null;
    barcode?: string | null;
    is_base_unit: boolean;
    unit_of_measure?: UnitOfMeasure;
};

export type Product = {
    id: number;
    product_type: ProductType;
    brand_name: string;
    generic_name?: string | null; // Nullable for groceries & consumer goods
    dosage_strength?: string | null; // 500mg for meds or 500ml/135g for groceries
    dosage_form?: string | null; // Tablet/Capsule for meds; Bar/Bottle/Pack for groceries
    category?: string | null;
    category_id?: number | null;
    product_category?: Category | null;
    location_id?: number | null;
    location?: Pick<Location, 'id' | 'name'> & { is_active?: boolean } | null;
    sku: string;
    barcode?: string | null;
    classification: DrugClassification;
    requires_prescription: boolean;
    is_vatable: boolean;
    sc_pwd_discountable: boolean; // True for medicines & medical supplies, False for standard groceries
    track_batch_expiry?: boolean; // True = FEFO batches (medicines & perishable goods), False = Simple Stock (groceries)
    stock_quantity?: number;
    reorder_level: number;
    storage_conditions?: string | null;
    description?: string | null;
    is_active: boolean;
    full_name?: string;
    total_stock?: number;
    total_stock_base?: number;
    units?: ProductUnit[];
    base_unit?: ProductUnit;
    created_at?: string;
    updated_at?: string;
};

export type ProductBatch = {
    id: number;
    product_id: number;
    batch_number: string;
    expiry_date: string;
    manufacturing_date?: string | null;
    received_date?: string | null;
    quantity_received?: number;
    quantity_remaining: number;
    unit_cost: number;
    supplier_name?: string | null;
    supplier_invoice_no?: string | null;
    status: 'active' | 'near_expiry' | 'expired' | 'quarantined' | 'depleted';
    notes?: string | null;
    days_until_expiry?: number;
    computed_status?: string;
    total_cost_value?: number;
    product?: Product;
    created_at?: string;
    updated_at?: string;
};

export type ShiftCashDrop = {
    id: number;
    cashier_shift_id: number;
    cashier_id: number;
    type: 'drop_to_vault' | 'petty_cash_expense' | 'float_replenishment';
    amount: number | string;
    reason: string;
    authorized_by?: number | null;
    authorizer?: { id: number; name: string } | null;
    created_at: string;
};

export type CashierShift = {
    id: number;
    cashier_id: number;
    device_terminal_id?: string;
    opening_float: number | string;
    cash_sales_total?: number | string;
    non_cash_sales_total?: number | string;
    cash_drops_total?: number | string;
    closing_cash?: number | string | null;
    expected_cash?: number | string | null;
    cash_difference?: number | string | null;
    current_drawer_cash?: number;
    is_over_short?: 'in_progress' | 'balanced' | 'overage' | 'shortage';
    denomination_breakdown?: Record<string, number> | null;
    status: 'open' | 'closed';
    opened_at: string;
    closed_at?: string | null;
    notes?: string | null;
    cashier?: {
        id: number;
        name: string;
        email: string;
        role?: string;
    };
    cash_drops?: ShiftCashDrop[];
    created_at?: string;
    updated_at?: string;
};

export type DiscountType = {
    id: number;
    name: string;
    code: string;
    percentage: number | string;
    is_vat_exempt: boolean;
    requires_id: boolean;
    requires_booklet: boolean;
    applies_to: 'medicines_and_supplies' | 'all' | 'groceries_only';
    is_statutory: boolean;
    legal_basis?: string | null;
    description?: string | null;
    is_active: boolean;
};

export type StatutoryDiscountLog = {
    id: number;
    discount_type_id: number;
    customer_name: string;
    id_number: string;
    booklet_number?: string | null;
    gross_amount: number | string;
    vat_exempt_amount: number | string;
    vat_relief_amount: number | string;
    discount_amount: number | string;
    net_amount: number | string;
    cashier_name?: string | null;
    cashier_id?: number | null;
    recorded_at: string;
    discount_type?: DiscountType;
};

export type PhilippineDiscountType = 'none' | 'senior_citizen' | 'pwd' | 'regular_promo';

export type PrescriptionInfo = {
    doctor_name: string;
    doctor_license_no: string;
    doctor_ptr_no?: string;
    patient_name: string;
    patient_age?: number;
    patient_address?: string;
};

export type CartItem = {
    cart_id: string; // unique frontend client id
    product_id: number;
    product: Product;
    unit_of_measure_id: number;
    unit_of_measure: UnitOfMeasure;
    conversion_factor: number;
    quantity: number;
    unit_price: number;
    /** Catalog price of the selected unit (before any cashier override). */
    original_price?: number;
    /** Cashier-entered selling price; null/undefined when using the catalog price. */
    price_override?: number | null;
    subtotal: number;
    discount_type?: 'fixed' | 'percent';
    discount_value?: number;
    requires_prescription: boolean;
    is_vatable: boolean;
    sc_pwd_discountable: boolean;
};

export type TransactionItem = {
    id: number;
    transaction_id: number;
    product_id: number;
    product_batch_id?: number | null;
    unit_of_measure_id: number;
    conversion_factor: number;
    quantity: number;
    quantity_in_base_units: number;
    unit_price: number | string;
    subtotal: number | string;
    discount_amount: number | string;
    total_amount: number | string;
    is_vatable: boolean;
    sc_pwd_discountable: boolean;
    product?: Product;
    unit_of_measure?: UnitOfMeasure;
    batch?: ProductBatch;
    /** Quantity already returned (sum of sales_return_items), present in POS history. */
    returned_quantity?: number | string | null;
};

export type SalesReturnSummary = {
    id: number;
    return_number: string;
    original_transaction_id: number;
    exchange_transaction_id?: number | null;
    total_credit: number | string;
    reason?: string | null;
    original_transaction?: { id: number; invoice_number: string } | null;
};

/** A return selected in the POS, waiting to be applied to the next checkout (exchange). */
export type ExchangeDraft = {
    transaction_id: number;
    invoice_number: string;
    reason: string | null;
    credit: number;
    items: {
        transaction_item_id: number;
        name: string;
        quantity: number;
        disposition: 'restock' | 'waste';
        credit: number;
    }[];
};

export type Transaction = {
    id: number;
    invoice_number: string;
    cashier_shift_id: number;
    cashier_id: number;
    subtotal: number | string;
    vatable_sales: number | string;
    vat_exempt_sales: number | string;
    vat_amount: number | string;
    vat_relief_amount: number | string;
    discount_amount: number | string;
    discount_type_id?: number | null;
    customer_name?: string | null;
    customer_id_number?: string | null;
    customer_booklet_number?: string | null;
    total_amount: number | string;
    /** Credit from returned items applied to this (exchange) sale. */
    return_credit_amount?: number | string;
    paid_amount: number | string;
    change_amount: number | string;
    payment_method: 'cash' | 'gcash' | 'maya' | 'card';
    payment_reference?: string | null;
    status: 'completed' | 'cancelled' | 'refunded';
    notes?: string | null;
    items?: TransactionItem[];
    exchange_return?: SalesReturnSummary | null;
    prescription?: PrescriptionInfo | null;
    discount_type?: DiscountType | null;
    cashier?: {
        id: number;
        name: string;
        email?: string;
    };
    created_at?: string;
    updated_at?: string;
};

export type HeldCart = {
    id: number;
    cashier_id: number;
    cart_reference: string;
    cart_data: CartItem[];
    created_at: string;
};

export type StockMovement = {
    id: number;
    product_id: number;
    product_batch_id?: number | null;
    unit_of_measure_id?: number | null;
    movement_type: 'sale' | 'purchase_receiving' | 'adjustment_in' | 'adjustment_out' | 'return' | 'waste_expired';
    quantity: number | string;
    quantity_in_base_units: number | string;
    balance_before: number | string;
    balance_after: number | string;
    reference_type?: string | null;
    reference_id?: string | null;
    user_id?: number | null;
    notes?: string | null;
    product?: Product;
    batch?: ProductBatch;
    unit_of_measure?: UnitOfMeasure;
    user?: {
        id: number;
        name: string;
        email: string;
    };
    created_at: string;
};
