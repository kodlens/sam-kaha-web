import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { Head, router } from '@inertiajs/react';
import CashierLayout from '@/layouts/cashier-layout';
import {
    Input,
    Button,
    Tag,
    Empty,
    Modal,
    Typography,
    InputNumber,
    Form,
    Radio,
    message,
    Drawer,
    Popconfirm,
    Select,
} from 'antd';
import {
    BarcodeOutlined,
    SearchOutlined,
    ShoppingCartOutlined,
    DeleteOutlined,
    PlusOutlined,
    MinusOutlined,
    IdcardOutlined,
    PauseCircleOutlined,
    CreditCardOutlined,
    DollarOutlined,
    MobileOutlined,
    CloseOutlined,
    LoadingOutlined,
    TagOutlined,
    EditOutlined,
    EnvironmentOutlined,
    SwapOutlined,
} from '@ant-design/icons';
import { START_EXCHANGE_EVENT } from '@/components/cashier-transaction-history';
import PosReceiptSlip from '@/components/pos-receipt-slip';
import PosSaleSummaryModal from '@/components/pos-sale-summary-modal';
import { useBusinessSettings } from '@/hooks/use-business-settings';
import { buildCsrfHeaders } from '@/lib/csrf';
import type {
    CashierShift,
    Category,
    Product,
    ProductUnit,
    DiscountType,
    HeldCart,
    CartItem,
    ExchangeDraft,
    Transaction,
} from '@/types/pharmacy';

const { Title, Text } = Typography;

interface PosProps {
    cashier: {
        id: number;
        name: string;
        email: string;
        role: string;
    };
    shift: CashierShift | null;
    products: Product[];
    categories?: Category[];
    discountTypes: DiscountType[];
    heldCarts: HeldCart[];
}

// Wait this long after the last keystroke before searching. Barcode scanners
// finish typing well within this window and send Enter, which takes over.
const SEARCH_DEBOUNCE_MS = 350;
const MIN_SEARCH_CHARS = 2;

export default function PosTerminal({
    cashier,
    shift,
    products = [],
    categories = [],
    discountTypes = [],
    heldCarts = [],
}: PosProps) {
    const { receiptTitle } = useBusinessSettings();
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<'all' | 'medicine' | 'grocery' | 'medical_supply'>('all');
    const [selectedSubCategory, setSelectedSubCategory] = useState<string>('all');
    const [displayedProducts, setDisplayedProducts] = useState<Product[]>(products);
    const [hasSearched, setHasSearched] = useState<boolean>(products.length > 0);
    const [isFetchingProducts, setIsFetchingProducts] = useState<boolean>(false);
    const [lastFetchedQuery, setLastFetchedQuery] = useState<string>('');
    const searchInputRef = useRef<any>(null);
    const abortControllerRef = useRef<AbortController | null>(null);
    const debounceTimerRef = useRef<number | null>(null);

    // Active Cart
    const [cart, setCart] = useState<CartItem[]>([]);
    const [editingDiscountCartId, setEditingDiscountCartId] = useState<string | null>(null);
    const [editingPriceCartId, setEditingPriceCartId] = useState<string | null>(null);
    const [priceDraft, setPriceDraft] = useState<number | null>(null);
    const [orderDiscountType, setOrderDiscountType] = useState<'percent' | 'fixed'>('percent');
    const [orderDiscountValue, setOrderDiscountValue] = useState<number>(0);
    const [isOrderDiscountOpen, setIsOrderDiscountOpen] = useState<boolean>(false);

    // Discount state
    const [selectedDiscountId, setSelectedDiscountId] = useState<number | null>(null);
    const [isDiscountModalOpen, setIsDiscountModalOpen] = useState(false);
    const [discountForm] = Form.useForm();
    const [customerDetails, setCustomerDetails] = useState<{
        name: string;
        idNumber: string;
        bookletNumber: string;
    }>({ name: '', idNumber: '', bookletNumber: '' });

    // Held carts state
    const [isHeldCartsDrawerOpen, setIsHeldCartsDrawerOpen] = useState(false);
    const [isHoldModalOpen, setIsHoldModalOpen] = useState(false);
    const [recallingCartId, setRecallingCartId] = useState<number | null>(null);
    const [holdForm] = Form.useForm();

    // Checkout state
    const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
    const [checkoutForm] = Form.useForm();
    const [paymentMethod, setPaymentMethod] = useState<'cash' | 'gcash' | 'maya' | 'card'>('cash');
    const [tenderedCash, setTenderedCash] = useState<number | null>(null);
    const [tenderMode, setTenderMode] = useState<'set' | 'add'>('set');
    const [isSubmittingCheckout, setIsSubmittingCheckout] = useState(false);

    // Completed Transaction & Receipt Modal
    const [completedTransaction, setCompletedTransaction] = useState<Transaction | null>(null);
    const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
    const [isSaleSummaryOpen, setIsSaleSummaryOpen] = useState(false);

    // Exchange: a return started from Transaction History, credited on the next checkout.
    const [exchangeDraft, setExchangeDraft] = useState<ExchangeDraft | null>(null);

    useEffect(() => {
        const onStartExchange = (e: Event) => {
            const draft = (e as CustomEvent<ExchangeDraft>).detail;
            if (draft) {
                setExchangeDraft(draft);
                window.setTimeout(() => searchInputRef.current?.focus(), 80);
            }
        };
        window.addEventListener(START_EXCHANGE_EVENT, onStartExchange);
        return () => window.removeEventListener(START_EXCHANGE_EVENT, onStartExchange);
    }, []);

    const handleCloseSaleSummary = useCallback(() => {
        setIsSaleSummaryOpen(false);
        setCompletedTransaction(null);
        window.setTimeout(() => {
            searchInputRef.current?.focus();
        }, 80);
    }, []);

    // Category pills narrowed by active department tab (counts come from server categories prop)
    const visibleCategoryPills = useMemo(() => {
        return categories
            .filter((c) => c.is_active && (selectedCategory === 'all' || c.department === selectedCategory))
            .map((c) => ({
                key: c.name,
                label: c.name,
                count: c.products_count ?? 0,
            }));
    }, [categories, selectedCategory]);

    // Sync freshly fetched stock numbers into any matching items already in the cart
    const syncCartStockFromProducts = useCallback((freshProducts: Product[]) => {
        if (freshProducts.length === 0) return;
        const mapById = new Map<number, Product>();
        for (const fp of freshProducts) {
            mapById.set(fp.id, fp);
        }

        setCart((prev) => {
            let changed = false;
            const next = prev.map((item) => {
                const fresh = mapById.get(item.product_id);
                if (fresh && fresh.total_stock_base !== item.product.total_stock_base) {
                    changed = true;
                    return { ...item, product: fresh };
                }
                return item;
            });
            return changed ? next : prev;
        });
    }, []);

    // On-demand real-time product & stock fetch (never triggered while typing)
    const fetchPosProducts = useCallback(
        async (params: {
            query: string;
            department: 'all' | 'medicine' | 'grocery' | 'medical_supply';
            category: string;
            mode: 'enter' | 'filter' | 'search';
        }): Promise<{ barcodeMatched: boolean; matchedProduct?: Product; matchedUnitId?: number }> => {
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
            const controller = new AbortController();
            abortControllerRef.current = controller;

            setIsFetchingProducts(true);

            try {
                const urlParams = new URLSearchParams({
                    query: params.query.trim(),
                    department: params.department,
                    category: params.category,
                    mode: params.mode,
                });

                const response = await fetch(`/cashier/pos/products?${urlParams.toString()}`, {
                    method: 'GET',
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    signal: controller.signal,
                });

                if (!response.ok) {
                    throw new Error('Failed to fetch live product inventory.');
                }

                const data: {
                    barcode_match: { product: Product; unit_of_measure_id: number } | null;
                    products: Product[];
                } = await response.json();

                if (data.barcode_match && data.barcode_match.product) {
                    const matchedProd = data.barcode_match.product;
                    syncCartStockFromProducts([matchedProd]);
                    setDisplayedProducts((prev) =>
                        prev.map((p) => (p.id === matchedProd.id ? matchedProd : p))
                    );
                    return {
                        barcodeMatched: true,
                        matchedProduct: matchedProd,
                        matchedUnitId: data.barcode_match.unit_of_measure_id,
                    };
                }

                const freshList = data.products || [];
                setDisplayedProducts(freshList);
                setHasSearched(true);
                setLastFetchedQuery(params.query.trim());
                syncCartStockFromProducts(freshList);

                return { barcodeMatched: false };
            } catch (err: any) {
                if (err?.name !== 'AbortError') {
                    message.error(err?.message || 'Unable to load products from server.');
                }
                return { barcodeMatched: false };
            } finally {
                if (abortControllerRef.current === controller) {
                    setIsFetchingProducts(false);
                }
            }
        },
        [syncCartStockFromProducts]
    );

    const clearPendingSearch = useCallback(() => {
        if (debounceTimerRef.current !== null) {
            window.clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }
    }, []);

    useEffect(() => clearPendingSearch, [clearPendingSearch]);

    // Search-as-you-type (debounced keyword search; never auto-adds to cart).
    // Barcode scanners type the code in a burst and send Enter, which cancels the
    // pending debounce and runs the barcode-first path in executeEnterSearch.
    const handleSearchChange = (value: string) => {
        setSearchQuery(value);
        clearPendingSearch();

        const trimmed = value.trim();

        if (!trimmed) {
            if (selectedCategory === 'all' && selectedSubCategory === 'all') {
                abortControllerRef.current?.abort();
                setIsFetchingProducts(false);
                setDisplayedProducts([]);
                setHasSearched(false);
                setLastFetchedQuery('');
            } else {
                void fetchPosProducts({
                    query: '',
                    department: selectedCategory,
                    category: selectedSubCategory,
                    mode: 'filter',
                });
            }
            return;
        }

        if (trimmed.length < MIN_SEARCH_CHARS) return;

        const department = selectedCategory;
        const category = selectedSubCategory;
        debounceTimerRef.current = window.setTimeout(() => {
            debounceTimerRef.current = null;
            void fetchPosProducts({ query: trimmed, department, category, mode: 'search' });
        }, SEARCH_DEBOUNCE_MS);
    };

    // Enter (barcode scanner or manual): exact barcode match first, then keyword search
    const executeEnterSearch = async () => {
        clearPendingSearch();
        const trimmed = searchQuery.trim();

        // If query is cleared and no department/category filter is active, reset to clean empty view
        if (!trimmed && selectedCategory === 'all' && selectedSubCategory === 'all') {
            setDisplayedProducts([]);
            setHasSearched(false);
            setLastFetchedQuery('');
            return;
        }

        const result = await fetchPosProducts({
            query: trimmed,
            department: selectedCategory,
            category: selectedSubCategory,
            mode: 'enter',
        });

        if (result.barcodeMatched && result.matchedProduct) {
            const prod = result.matchedProduct;
            const unit =
                prod.units?.find((u) => u.unit_of_measure_id === result.matchedUnitId) ||
                prod.units?.find((u) => u.is_base_unit) ||
                prod.units?.[0];

            if (unit && unit.unit_of_measure) {
                addToCart(prod, unit);
            }
            setSearchQuery('');
            searchInputRef.current?.focus();
        }
    };

    const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            void executeEnterSearch();
        }
    };

    // Add item to cart with strict inventory checks
    const addToCart = (product: Product, unit: ProductUnit) => {
        if (!unit.unit_of_measure) return;
        const uom = unit.unit_of_measure;
        const availableBaseUnits = Number(product.total_stock_base ?? product.total_stock ?? 0);

        // Block if out of stock
        if (availableBaseUnits <= 0) {
            message.error(`Cannot add "${product.brand_name}": Out of stock (0 available)!`);
            return;
        }

        // Calculate current base units already in cart for this product
        const currentCartBaseUnits = cart
            .filter((item) => item.product_id === product.id)
            .reduce((sum, item) => sum + item.quantity * item.conversion_factor, 0);

        const neededBaseUnits = Number(unit.conversion_factor || 1);

        if (currentCartBaseUnits + neededBaseUnits > availableBaseUnits) {
            const remainingBaseUnits = Math.max(0, availableBaseUnits - currentCartBaseUnits);
            message.warning(
                `Insufficient stock for "${product.brand_name}" (${uom.name}). Only ${remainingBaseUnits} base units remaining.`
            );
            return;
        }

        const cartId = `${product.id}-${unit.unit_of_measure_id}`;

        setCart((prevCart) => {
            const existingIndex = prevCart.findIndex((item) => item.cart_id === cartId);

            if (existingIndex > -1) {
                // Increment qty
                const updated = [...prevCart];
                const current = updated[existingIndex];
                const newQty = current.quantity + 1;
                updated[existingIndex] = {
                    ...current,
                    quantity: newQty,
                    subtotal: Math.round(newQty * current.unit_price * 100) / 100,
                };
                return updated;
            }

            // Add new item
            const unitPrice = Number(unit.price);
            return [
                ...prevCart,
                {
                    cart_id: cartId,
                    product_id: product.id,
                    product: product,
                    unit_of_measure_id: unit.unit_of_measure_id,
                    unit_of_measure: uom,
                    conversion_factor: unit.conversion_factor,
                    quantity: 1,
                    unit_price: unitPrice,
                    original_price: unitPrice,
                    price_override: null,
                    subtotal: unitPrice,
                    discount_type: 'percent',
                    discount_value: 0,
                    requires_prescription: Boolean(product.requires_prescription),
                    is_vatable: Boolean(product.is_vatable),
                    sc_pwd_discountable: Boolean(product.sc_pwd_discountable),
                },
            ];
        });
        message.success(`Added ${product.brand_name} (${uom.name})`);
    };

    // Update cart item quantity with strict stock bounds check
    // Set an exact quantity for a cart line, capped by stock shared across lines of the same product
    const setItemQuantity = (cartId: string, requestedQty: number) => {
        const targetItem = cart.find((item) => item.cart_id === cartId);
        if (!targetItem) return;

        let newQty = Math.max(1, Math.floor(Number(requestedQty) || 0));

        // Only enforce the stock cap when increasing (decreasing is always allowed)
        if (newQty > Number(targetItem.quantity)) {
            const availableBaseUnits = Number(
                targetItem.product.total_stock_base ?? targetItem.product.total_stock ?? 0
            );
            const otherLinesBaseUnits = cart
                .filter((item) => item.product_id === targetItem.product_id && item.cart_id !== cartId)
                .reduce((sum, item) => sum + item.quantity * item.conversion_factor, 0);
            const factor = Number(targetItem.conversion_factor || 1);
            const maxQty = Math.floor((availableBaseUnits - otherLinesBaseUnits) / factor);

            if (newQty > maxQty) {
                const capped = Math.max(Number(targetItem.quantity), maxQty);
                message.warning(
                    `Cannot add more "${targetItem.product.brand_name}": Maximum available stock is ${availableBaseUnits} base units` +
                        (capped !== Number(targetItem.quantity) ? ` (set to ${capped}).` : '.')
                );
                newQty = capped;
            }
        }

        if (newQty === Number(targetItem.quantity)) return;

        setCart((prev) =>
            prev.map((item) => {
                if (item.cart_id !== cartId) return item;
                const unitPrice = Number(item.unit_price) || 0;
                const nextSubtotal = Math.round(newQty * unitPrice * 100) / 100;
                const discType = item.discount_type === 'fixed' ? 'fixed' : 'percent';
                const rawDiscVal = Math.max(0, Number(item.discount_value || 0));
                const clampedDiscVal =
                    discType === 'percent' ? Math.min(100, rawDiscVal) : Math.min(nextSubtotal, rawDiscVal);

                return {
                    ...item,
                    quantity: newQty,
                    unit_price: unitPrice,
                    subtotal: nextSubtotal,
                    discount_type: discType,
                    discount_value: clampedDiscVal,
                };
            })
        );
    };

    // − / + stepper: − at 1 removes the line
    const updateQuantity = (cartId: string, delta: number) => {
        const targetItem = cart.find((item) => item.cart_id === cartId);
        if (!targetItem) return;
        const nextQty = Number(targetItem.quantity) + delta;
        if (nextQty <= 0) {
            setCart((prev) => prev.filter((item) => item.cart_id !== cartId));
            return;
        }
        setItemQuantity(cartId, nextQty);
    };

    // Draft text for the typed quantity box, keyed by cart line
    const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
    const skipQtyCommitRef = useRef(false);

    const clearQtyDraft = (cartId: string) =>
        setQtyDrafts((prev) => {
            if (!(cartId in prev)) return prev;
            const next = { ...prev };
            delete next[cartId];
            return next;
        });

    const commitQtyDraft = (cartId: string) => {
        if (skipQtyCommitRef.current) {
            skipQtyCommitRef.current = false;
            clearQtyDraft(cartId);
            return;
        }
        const draft = qtyDrafts[cartId];
        if (draft !== undefined) {
            const parsed = parseInt(draft, 10);
            if (Number.isFinite(parsed) && parsed > 0) {
                setItemQuantity(cartId, parsed);
            }
        }
        clearQtyDraft(cartId);
    };

    const computeItemManualDiscount = useCallback((item: CartItem): number => {
        const lineGross = Number(item.subtotal) || 0;
        const rawVal = Math.max(0, Number(item.discount_value || 0));
        if (rawVal <= 0 || lineGross <= 0) return 0;

        if (item.discount_type !== 'fixed') {
            const pct = Math.min(100, rawVal);
            return Math.round(lineGross * (pct / 100) * 100) / 100;
        }

        return Math.round(Math.min(lineGross, rawVal) * 100) / 100;
    }, []);

    const updateItemDiscount = (
        cartId: string,
        nextType: 'fixed' | 'percent',
        nextValue: number,
    ) => {
        setCart((prev) =>
            prev.map((item) => {
                if (item.cart_id !== cartId) return item;
                const lineGross = Number(item.subtotal) || 0;
                const safeVal = Number.isFinite(nextValue) ? Math.max(0, nextValue) : 0;
                const clamped =
                    nextType === 'percent'
                        ? Math.min(100, safeVal)
                        : Math.min(lineGross, safeVal);

                return {
                    ...item,
                    discount_type: nextType,
                    discount_value: Math.round(clamped * 100) / 100,
                };
            }),
        );
    };

    // Cashier price override: changes the selling unit price of one cart line.
    // Passing null (or the catalog price) restores the regular price.
    const updateItemPrice = (cartId: string, nextPrice: number | null) => {
        setCart((prev) =>
            prev.map((item) => {
                if (item.cart_id !== cartId) return item;
                const catalogPrice = Number(item.original_price ?? item.unit_price) || 0;
                const requested =
                    nextPrice !== null && Number.isFinite(nextPrice) && nextPrice > 0
                        ? Math.round(nextPrice * 100) / 100
                        : catalogPrice;
                const isOverride = requested !== catalogPrice;
                const nextSubtotal = Math.round(item.quantity * requested * 100) / 100;
                const discType = item.discount_type === 'fixed' ? 'fixed' : 'percent';
                const rawDiscVal = Math.max(0, Number(item.discount_value || 0));

                return {
                    ...item,
                    original_price: catalogPrice,
                    unit_price: requested,
                    price_override: isOverride ? requested : null,
                    subtotal: nextSubtotal,
                    discount_value:
                        discType === 'fixed' ? Math.min(nextSubtotal, rawDiscVal) : rawDiscVal,
                };
            }),
        );
    };

    const clearItemDiscount = (cartId: string) => {
        setCart((prev) =>
            prev.map((item) =>
                item.cart_id === cartId
                    ? { ...item, discount_value: 0 }
                    : item,
            ),
        );
        setEditingDiscountCartId((prev) => (prev === cartId ? null : prev));
    };

    // Remove item from cart
    const removeFromCart = (cartId: string) => {
        setCart((prev) => prev.filter((item) => item.cart_id !== cartId));
        setEditingDiscountCartId((prev) => (prev === cartId ? null : prev));
    };

    // Clear entire cart
    const clearCart = () => {
        setCart([]);
        setEditingDiscountCartId(null);
        setOrderDiscountType('percent');
        setOrderDiscountValue(0);
        setIsOrderDiscountOpen(false);
        setSelectedDiscountId(null);
        setCustomerDetails({ name: '', idNumber: '', bookletNumber: '' });
    };

    // Selected Discount Object
    const currentDiscount = useMemo(() => {
        return discountTypes.find((d) => d.id === selectedDiscountId) || null;
    }, [discountTypes, selectedDiscountId]);

    // Live Statutory, Per-Item, All-Items & Tax Calculations (Philippine Formula)
    const calculation = useMemo(() => {
        let grossSubtotal = 0;
        let vatReliefAmount = 0;
        let itemDiscountAmount = 0;
        let statutoryOrPromoDiscountAmount = 0;
        let orderEligibleBase = 0;

        const isScPwd = Boolean(
            currentDiscount &&
                currentDiscount.is_statutory &&
                Number(currentDiscount.percentage) > 0,
        );
        const orderPromoPct =
            currentDiscount && !currentDiscount.is_statutory
                ? Math.max(0, Number(currentDiscount.percentage) || 0)
                : 0;

        const stagedLines: {
            mode: 'statutory' | 'eligible';
            isVatable: boolean;
            vatExemptStatutory: number;
            netBeforeOrderDisc: number;
        }[] = [];

        for (const item of cart) {
            const lineSubtotal = Number(item.subtotal) || 0;
            grossSubtotal += lineSubtotal;

            const manualDisc = computeItemManualDiscount(item);

            if (manualDisc > 0) {
                const lineNet = Math.max(0, lineSubtotal - manualDisc);
                itemDiscountAmount += manualDisc;
                orderEligibleBase += lineNet;
                stagedLines.push({
                    mode: 'eligible',
                    isVatable: item.is_vatable,
                    vatExemptStatutory: 0,
                    netBeforeOrderDisc: lineNet,
                });
            } else if (isScPwd && item.sc_pwd_discountable && currentDiscount) {
                const netPrice = item.is_vatable ? lineSubtotal / 1.12 : lineSubtotal;
                const relief = item.is_vatable ? lineSubtotal - netPrice : 0;
                const disc = netPrice * (Number(currentDiscount.percentage) / 100);

                vatReliefAmount += relief;
                statutoryOrPromoDiscountAmount += disc;
                stagedLines.push({
                    mode: 'statutory',
                    isVatable: item.is_vatable,
                    vatExemptStatutory: netPrice,
                    netBeforeOrderDisc: netPrice - disc,
                });
            } else {
                const promoDisc =
                    orderPromoPct > 0 ? lineSubtotal * (orderPromoPct / 100) : 0;
                const lineNet = Math.max(0, lineSubtotal - promoDisc);
                statutoryOrPromoDiscountAmount += promoDisc;
                orderEligibleBase += lineNet;
                stagedLines.push({
                    mode: 'eligible',
                    isVatable: item.is_vatable,
                    vatExemptStatutory: 0,
                    netBeforeOrderDisc: lineNet,
                });
            }
        }

        const safeOrderDiscVal = Math.max(0, Number(orderDiscountValue) || 0);
        let allItemsDiscountAmount = 0;
        if (safeOrderDiscVal > 0 && orderEligibleBase > 0) {
            if (orderDiscountType === 'fixed') {
                allItemsDiscountAmount =
                    Math.round(Math.min(orderEligibleBase, safeOrderDiscVal) * 100) / 100;
            } else {
                const clampedPct = Math.min(100, safeOrderDiscVal);
                allItemsDiscountAmount =
                    Math.round(orderEligibleBase * (clampedPct / 100) * 100) / 100;
            }
        }

        let vatableSales = 0;
        let vatExemptSales = 0;
        let vatAmount = 0;
        let remainingAllItemsDisc = allItemsDiscountAmount;

        const eligibleIndices = stagedLines
            .map((l, idx) => (l.mode === 'eligible' && l.netBeforeOrderDisc > 0 ? idx : -1))
            .filter((idx) => idx >= 0);
        const lastEligibleIdx =
            eligibleIndices.length > 0 ? eligibleIndices[eligibleIndices.length - 1] : -1;

        stagedLines.forEach((line, idx) => {
            if (line.mode === 'statutory') {
                vatExemptSales += line.vatExemptStatutory;
                return;
            }

            let orderShare = 0;
            if (allItemsDiscountAmount > 0 && orderEligibleBase > 0 && line.netBeforeOrderDisc > 0) {
                if (idx === lastEligibleIdx) {
                    orderShare = Math.min(
                        line.netBeforeOrderDisc,
                        Math.max(0, remainingAllItemsDisc),
                    );
                } else {
                    const ratio = line.netBeforeOrderDisc / orderEligibleBase;
                    orderShare = Math.min(
                        line.netBeforeOrderDisc,
                        Math.round(allItemsDiscountAmount * ratio * 100) / 100,
                    );
                    remainingAllItemsDisc =
                        Math.round((remainingAllItemsDisc - orderShare) * 100) / 100;
                }
            }

            const finalLineNet = Math.max(0, line.netBeforeOrderDisc - orderShare);
            if (line.isVatable) {
                const netOfVat = finalLineNet / 1.12;
                vatableSales += netOfVat;
                vatAmount += finalLineNet - netOfVat;
            } else {
                vatExemptSales += finalLineNet;
            }
        });

        const discountAmount =
            itemDiscountAmount + statutoryOrPromoDiscountAmount + allItemsDiscountAmount;
        const netTotal = Math.max(
            0,
            grossSubtotal - vatReliefAmount - discountAmount,
        );

        return {
            grossSubtotal: Math.round(grossSubtotal * 100) / 100,
            orderEligibleBase: Math.round(orderEligibleBase * 100) / 100,
            vatableSales: Math.round(vatableSales * 100) / 100,
            vatExemptSales: Math.round(vatExemptSales * 100) / 100,
            vatAmount: Math.round(vatAmount * 100) / 100,
            vatReliefAmount: Math.round(vatReliefAmount * 100) / 100,
            itemDiscountAmount: Math.round(itemDiscountAmount * 100) / 100,
            allItemsDiscountAmount: Math.round(allItemsDiscountAmount * 100) / 100,
            orderDiscountAmount: Math.round(statutoryOrPromoDiscountAmount * 100) / 100,
            discountAmount: Math.round(discountAmount * 100) / 100,
            netTotal: Math.round(netTotal * 100) / 100,
        };
    }, [
        cart,
        currentDiscount,
        computeItemManualDiscount,
        orderDiscountType,
        orderDiscountValue,
    ]);

    // Check if cart contains any prescription items
    const hasPrescriptionItems = useMemo(() => {
        return cart.some((item) => item.requires_prescription);
    }, [cart]);

    // Exchange (return credit applied to this sale). The new items must cover the credit.
    const exchangeCredit = exchangeDraft?.credit ?? 0;
    const exchangeShortfall = exchangeDraft !== null && calculation.netTotal + 0.001 < exchangeCredit;
    const amountDue = Math.max(0, Math.round((calculation.netTotal - exchangeCredit) * 100) / 100);
    const checkoutBlocked =
        exchangeShortfall || (paymentMethod === 'cash' && (tenderedCash === null || tenderedCash < amountDue));

    const cancelExchange = () => {
        setExchangeDraft(null);
        message.info('Exchange cancelled.');
    };

    // Quick tender bills
    const quickTenderOptions = useMemo(() => {
        const total = amountDue;
        const roundToNext100 = Math.ceil(total / 100) * 100;
        const roundToNext500 = Math.ceil(total / 500) * 500;
        const roundToNext1000 = Math.ceil(total / 1000) * 1000;

        const options = [total];
        if (roundToNext100 > total && !options.includes(roundToNext100)) options.push(roundToNext100);
        if (roundToNext500 > total && !options.includes(roundToNext500)) options.push(roundToNext500);
        if (roundToNext1000 > total && !options.includes(roundToNext1000)) options.push(roundToNext1000);

        return options;
    }, [amountDue]);

    // Open Checkout Modal
    const handleOpenCheckout = () => {
        if (!shift || shift.status !== 'open') {
            message.warning('Please open a cashier shift before proceeding to checkout.');
            return;
        }

        if (cart.length === 0) {
            message.warning('Cart is empty. Please add items first.');
            return;
        }

        if (exchangeShortfall) {
            message.warning(
                `New items must be at least ₱${exchangeCredit.toFixed(2)} to cover the return credit. Add ₱${(exchangeCredit - calculation.netTotal).toFixed(2)} more.`
            );
            return;
        }

        setTenderedCash(null);
        setTenderMode('set');
        checkoutForm.setFieldsValue({
            paid_amount: undefined,
            payment_method: 'cash',
        });
        setIsCheckoutModalOpen(true);
    };

    // Keyboard Shortcut F9 to trigger Checkout or submit
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'F9') {
                e.preventDefault();
                if (isSaleSummaryOpen) return;
                if (isReceiptModalOpen) {
                    setIsReceiptModalOpen(false);
                    searchInputRef.current?.focus();
                    return;
                }
                if (!isCheckoutModalOpen) {
                    handleOpenCheckout();
                } else if (!isSubmittingCheckout) {
                    checkoutForm.submit();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [shift, cart, calculation.netTotal, exchangeShortfall, isCheckoutModalOpen, isReceiptModalOpen, isSaleSummaryOpen, isSubmittingCheckout]);

    // Submit Checkout
    const handleCheckoutSubmit = async (values: any) => {
        if (exchangeShortfall) {
            message.warning(`New items must be at least ₱${exchangeCredit.toFixed(2)} to cover the return credit.`);
            return;
        }

        const cashPaid = paymentMethod === 'cash' ? Number(values.paid_amount ?? tenderedCash) : amountDue;

        if (paymentMethod === 'cash' && cashPaid < amountDue) {
            message.warning(
                `Insufficient cash! Customer provided ₱${cashPaid.toFixed(2)}, but total amount due is ₱${amountDue.toFixed(2)}.`
            );
            return;
        }

        setIsSubmittingCheckout(true);

        const payload = {
            items: cart.map((i) => ({
                product_id: i.product_id,
                unit_of_measure_id: i.unit_of_measure_id,
                conversion_factor: i.conversion_factor,
                quantity: i.quantity,
                unit_price: i.unit_price,
                price_override:
                    i.price_override != null && Number(i.price_override) > 0
                        ? Number(i.price_override)
                        : null,
                discount_type: i.discount_type === 'fixed' ? 'fixed' : 'percent',
                discount_value: Math.max(0, Number(i.discount_value || 0)),
            })),
            order_discount_type: orderDiscountType,
            order_discount_value: Math.max(0, Number(orderDiscountValue || 0)),
            discount_type_id: selectedDiscountId,
            customer_name: customerDetails.name || null,
            customer_id_number: customerDetails.idNumber || null,
            customer_booklet_number: customerDetails.bookletNumber || null,
            payment_method: paymentMethod,
            payment_reference: values.payment_reference || null,
            paid_amount: cashPaid,
            notes: values.notes || null,
            return: exchangeDraft
                ? {
                      transaction_id: exchangeDraft.transaction_id,
                      reason: exchangeDraft.reason,
                      items: exchangeDraft.items.map((i) => ({
                          transaction_item_id: i.transaction_item_id,
                          quantity: i.quantity,
                          disposition: i.disposition,
                      })),
                  }
                : null,
        };

        try {
            const response = await fetch('/cashier/pos/checkout', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    ...buildCsrfHeaders(),
                },
                body: JSON.stringify(payload),
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || data.message || 'Checkout failed');
            }

            // Success!
            message.success(`Sale completed! Invoice: ${data.transaction.invoice_number}`);
            setCompletedTransaction(data.transaction);
            setIsCheckoutModalOpen(false);
            clearCart();
            setExchangeDraft(null);
            setIsReceiptModalOpen(true);

            // Reload shift & categories in background, and refresh active POS search list if displayed
            router.reload({ only: ['shift', 'categories'] });
            if (hasSearched) {
                void fetchPosProducts({
                    query: lastFetchedQuery,
                    department: selectedCategory,
                    category: selectedSubCategory,
                    mode: 'filter',
                });
            }
        } catch (err: any) {
            message.error(err.message || 'Transaction could not be processed.');
        } finally {
            setIsSubmittingCheckout(false);
        }
    };

    // Hold Cart
    const handleHoldCart = (values: any) => {
        if (cart.length === 0) return;

        router.post(
            '/cashier/pos/hold-cart',
            {
                cart_reference: values.cart_reference || `Held Cart (${cart.length} items)`,
                cart_data: cart,
                order_discount_type: orderDiscountType,
                order_discount_value: Math.max(0, Number(orderDiscountValue || 0)),
            },
            {
                onSuccess: () => {
                    setIsHoldModalOpen(false);
                    holdForm.resetFields();
                    clearCart();
                    message.success('Cart successfully parked.');
                },
                onError: () => message.error('Failed to park cart.'),
            }
        );
    };

    // Recall Cart (re-hydrates items from live DB prices and stock)
    const handleRecallCart = async (held: HeldCart) => {
        setRecallingCartId(held.id);

        try {
            const response = await fetch(`/cashier/pos/held-cart/${held.id}/recall`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                    ...buildCsrfHeaders(),
                },
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.error || data.message || 'Failed to recall held cart.');
            }

            const recalledItems: CartItem[] = Array.isArray(data.items) ? data.items : [];
            const warnings: string[] = Array.isArray(data.warnings) ? data.warnings : [];

            setCart(recalledItems);
            if (data.order_discount && Number(data.order_discount.value) > 0) {
                setOrderDiscountType(
                    data.order_discount.type === 'fixed' ? 'fixed' : 'percent',
                );
                setOrderDiscountValue(Number(data.order_discount.value) || 0);
            } else {
                setOrderDiscountType('percent');
                setOrderDiscountValue(0);
            }
            setIsOrderDiscountOpen(false);
            setIsHeldCartsDrawerOpen(false);
            router.reload({ only: ['heldCarts'] });

            if (warnings.length > 0) {
                message.warning(warnings.join(' '));
            }
            if (recalledItems.length > 0) {
                message.success(`Resumed cart "${held.cart_reference}".`);
            } else if (warnings.length === 0) {
                message.info(`Held cart "${held.cart_reference}" had no valid items remaining.`);
            }
        } catch (err: any) {
            message.error(err?.message || 'Could not retrieve held cart.');
        } finally {
            setRecallingCartId(null);
        }
    };

    const handleDiscardHeldCart = (held: HeldCart) => {
        router.delete(`/cashier/pos/held-cart/${held.id}`, {
            preserveState: true,
            preserveScroll: true,
            onSuccess: () => message.success(`Discarded held cart "${held.cart_reference}".`),
            onError: () => message.error('Failed to discard held cart.'),
        });
    };

    return (
        <CashierLayout title="Pharma Express Terminal" shiftInfo={shift}>
            <Head title="Cashier POS Terminal" />

            <div className="flex-1 min-h-0 h-full grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
                {/* ========================================================================= */}
                {/* LEFT COLUMN: CATALOG SEARCH & DISPENSING SELECTION (7 COLS) */}
                {/* ========================================================================= */}
                <div className="lg:col-span-7 flex flex-col gap-2.5 h-full min-h-0 overflow-hidden">
                    {/* STANDBY BANNER IF SHIFT CLOSED */}
                    {(!shift || shift.status !== 'open') && (
                        <div className="bg-amber-50 border border-amber-300 px-3.5 py-2 rounded-xl flex items-center justify-between text-amber-900 text-xs shadow-2xs shrink-0">
                            <div className="flex items-center gap-2">
                                <span className="h-2.5 w-2.5 rounded-full bg-amber-500 animate-ping inline-block" />
                                <span className="font-bold">
                                    Register Drawer Standby: Click "Open Shift" in the top bar or below to start selling.
                                </span>
                            </div>
                        </div>
                    )}

                    {/* SEARCH & BARCODE SCANNER BAR */}
                    <div className="bg-white border border-slate-200 p-2.5 rounded-2xl flex flex-col sm:flex-row items-center gap-2 shadow-2xs shrink-0">
                        <div className="relative flex-1 w-full">
                            <Input
                                ref={searchInputRef}
                                size="large"
                                allowClear
                                prefix={
                                    isFetchingProducts ? (
                                        <LoadingOutlined className="text-emerald-600 mr-1.5" />
                                    ) : (
                                        <SearchOutlined className="text-emerald-600 mr-1.5" />
                                    )
                                }
                                suffix={
                                    <button
                                        type="button"
                                        onClick={() => void executeEnterSearch()}
                                        className="cursor-pointer bg-transparent border-none p-0"
                                        title="Enter: add exact barcode match"
                                    >
                                        <Tag color="green" className="font-mono font-bold text-[11px] m-0 cursor-pointer hover:opacity-90">
                                            Enter ↵
                                        </Tag>
                                    </button>
                                }
                                placeholder="Scan barcode or type product name to search…"
                                value={searchQuery}
                                onChange={(e) => handleSearchChange(e.target.value)}
                                onKeyDown={handleSearchKeyDown}
                                className="rounded-xl font-medium"
                                autoFocus
                            />
                        </div>

                        {/* DEPARTMENT FILTER TABS */}
                        <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
                            {[
                                { key: 'all', label: 'All Items' },
                                { key: 'medicine', label: '💊 Medicines' },
                                { key: 'grocery', label: '🛒 Groceries' },
                                { key: 'medical_supply', label: '🩹 Medical Supplies' },
                            ].map((tab) => (
                                <button
                                    key={tab.key}
                                    type="button"
                                    onClick={() => {
                                        const nextDept = tab.key as 'all' | 'medicine' | 'grocery' | 'medical_supply';
                                        setSelectedCategory(nextDept);
                                        setSelectedSubCategory('all');
                                        void fetchPosProducts({
                                            query: searchQuery,
                                            department: nextDept,
                                            category: 'all',
                                            mode: 'filter',
                                        });
                                    }}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap border cursor-pointer ${
                                        selectedCategory === tab.key && hasSearched
                                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                                            : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200 hover:text-slate-900'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                            {hasSearched && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        clearPendingSearch();
                                        abortControllerRef.current?.abort();
                                        setIsFetchingProducts(false);
                                        setSearchQuery('');
                                        setSelectedCategory('all');
                                        setSelectedSubCategory('all');
                                        setDisplayedProducts([]);
                                        setHasSearched(false);
                                        setLastFetchedQuery('');
                                        searchInputRef.current?.focus();
                                    }}
                                    title="Clear search results"
                                    className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-100 border border-slate-200 text-slate-600 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-600 transition-colors whitespace-nowrap cursor-pointer"
                                >
                                    <CloseOutlined />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* PRODUCT CATEGORY DROPDOWN */}
                    {visibleCategoryPills.length > 0 && (
                        <div className="flex items-center gap-2 py-0.5 px-0.5 shrink-0">
                            <span className="text-xs font-bold text-slate-600 whitespace-nowrap">Category:</span>
                            <Select
                                showSearch={{ optionFilterProp: 'searchLabel' }}
                                value={selectedSubCategory}
                                onChange={(nextCat: string) => {
                                    setSelectedSubCategory(nextCat);
                                    void fetchPosProducts({
                                        query: searchQuery,
                                        department: selectedCategory,
                                        category: nextCat,
                                        mode: 'filter',
                                    });
                                    window.setTimeout(() => searchInputRef.current?.focus(), 50);
                                }}
                                className="w-full sm:w-72"
                                popupMatchSelectWidth={false}
                                listHeight={320}
                                options={[
                                    {
                                        value: 'all',
                                        searchLabel: 'All Categories',
                                        label: <span className="font-semibold">All Categories</span>,
                                    },
                                    ...visibleCategoryPills.map((cat) => ({
                                        value: cat.key,
                                        searchLabel: cat.label,
                                        label: (
                                            <div className="flex items-center justify-between gap-3">
                                                <span className="truncate">{cat.label}</span>
                                                <span className="font-mono text-[10px] px-1.5 rounded-full font-bold bg-slate-100 text-slate-600">
                                                    {cat.count}
                                                </span>
                                            </div>
                                        ),
                                    })),
                                ]}
                            />
                            {selectedSubCategory !== 'all' && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedSubCategory('all');
                                        void fetchPosProducts({
                                            query: searchQuery,
                                            department: selectedCategory,
                                            category: 'all',
                                            mode: 'filter',
                                        });
                                    }}
                                    title="Clear category filter"
                                    className="text-xs font-semibold text-slate-500 hover:text-rose-600 whitespace-nowrap cursor-pointer"
                                >
                                    <CloseOutlined className="text-[10px]" /> Clear
                                </button>
                            )}
                        </div>
                    )}

                    {/* PRODUCTS GRID / LIST */}
                    <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
                        {isFetchingProducts && displayedProducts.length === 0 ? (
                            <div className="h-full min-h-55 bg-white border border-slate-200 rounded-2xl flex flex-col items-center justify-center text-slate-600 gap-2 shadow-2xs">
                                <LoadingOutlined className="text-3xl text-emerald-600" />
                                <p className="text-sm font-bold text-slate-700 m-0">
                                    Loading live inventory...
                                </p>
                            </div>
                        ) : !hasSearched ? (
                            <div className="h-full min-h-55 bg-white border border-slate-200 rounded-2xl flex flex-col items-center justify-center text-center px-6 text-slate-600 shadow-2xs">
                                <div className="h-12 w-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mb-3">
                                    <BarcodeOutlined className="text-2xl text-emerald-600" />
                                </div>
                                <p className="text-base font-extrabold text-slate-800 m-0">
                                    Ready to Scan or Search
                                </p>
                                <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-md m-0">
                                    Scan a barcode or start typing a product name, or click any category
                                    above to view live stock.
                                </p>
                            </div>
                        ) : displayedProducts.length === 0 ? (
                            <div className="h-64 bg-white border border-slate-200 rounded-2xl flex flex-col items-center justify-center shadow-2xs">
                                <Empty description={<span className="text-slate-500 text-sm font-medium">No matching products found</span>} />
                            </div>
                        ) : (
                            displayedProducts.map((product) => {
                                const stockBase = product.total_stock_base ?? 0;
                                const isOutOfStock = stockBase <= 0;

                                return (
                                    <div
                                        key={product.id}
                                        className="bg-white border border-slate-200 rounded-2xl p-3.5 hover:border-emerald-400 hover:shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                    >
                                        {/* Product Info */}
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                {/* Brand Name */}
                                                <h4 className="font-extrabold text-slate-900 text-sm sm:text-base m-0 truncate">
                                                    {product.brand_name}
                                                </h4>

                                                {/* Rx Tag */}
                                                {product.requires_prescription && (
                                                    <Tag color="error" className="font-bold text-[10px] m-0 uppercase">
                                                        Rx Required
                                                    </Tag>
                                                )}

                                                {/* Product Type Tag */}
                                                <Tag
                                                    color={
                                                        product.product_type === 'medicine'
                                                            ? 'green'
                                                            : product.product_type === 'grocery'
                                                            ? 'blue'
                                                            : 'purple'
                                                    }
                                                    className="text-[10px] m-0 capitalize font-bold"
                                                >
                                                    {product.product_type.replace('_', ' ')}
                                                </Tag>

                                                {/* Stock remaining badge */}
                                                <span
                                                    className={`text-xs font-mono font-bold px-2 py-0.5 rounded-md ${
                                                        isOutOfStock
                                                            ? 'bg-red-50 text-red-700 border border-red-200'
                                                            : stockBase <= 20
                                                            ? 'bg-amber-50 text-amber-800 border border-amber-300'
                                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                    }`}
                                                >
                                                    {stockBase} {product.base_unit?.unit_of_measure?.short_code || 'pcs'} in stock
                                                </span>

                                                {/* Shelf / storage location */}
                                                {product.location?.name ? (
                                                    <span
                                                        className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200"
                                                        title="Where this item is kept"
                                                    >
                                                        <EnvironmentOutlined />
                                                        {product.location.name}
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                                                        <EnvironmentOutlined />
                                                        No location set
                                                    </span>
                                                )}
                                            </div>

                                            {/* Generic Name & Dosage */}
                                            {product.generic_name && (
                                                <p className="text-xs text-emerald-700 font-semibold m-0 mt-0.5 truncate">
                                                    {product.generic_name} {product.dosage_strength && `• ${product.dosage_strength}`}
                                                </p>
                                            )}

                                            <p className="text-[11px] text-slate-500 m-0 mt-0.5">
                                                SKU: <span className="font-mono text-slate-700">{product.sku}</span>
                                                {product.barcode && (
                                                    <span>
                                                        {' '}| Barcode: <span className="font-mono text-slate-700">{product.barcode}</span>
                                                    </span>
                                                )}
                                            </p>
                                        </div>

                                        {/* Unit of Measure Action Chips */}
                                        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
                                            {product.units?.map((unit) => (
                                                <button
                                                    key={unit.id || unit.unit_of_measure_id}
                                                    type="button"
                                                    disabled={isOutOfStock}
                                                    onClick={() => addToCart(product, unit)}
                                                    className={`px-3.5 py-2 rounded-xl border text-left transition-all group min-w-19.5 ${
                                                        isOutOfStock
                                                            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                                            : 'bg-emerald-50/60 hover:bg-emerald-600 border-emerald-300 hover:border-emerald-600 text-slate-900 hover:text-white cursor-pointer shadow-2xs active:scale-95'
                                                    }`}
                                                >
                                                    <div
                                                        className={`text-[10px] uppercase font-bold leading-tight ${
                                                            isOutOfStock
                                                                ? 'text-slate-400'
                                                                : 'text-slate-600 group-hover:text-emerald-100'
                                                        }`}
                                                    >
                                                        + {unit.unit_of_measure?.name || 'Unit'}
                                                    </div>
                                                    <div
                                                        className={`text-sm font-mono font-extrabold leading-tight mt-0.5 ${
                                                            isOutOfStock
                                                                ? 'text-slate-400'
                                                                : 'text-emerald-700 group-hover:text-white'
                                                        }`}
                                                    >
                                                        ₱{Number(unit.price).toFixed(2)}
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* ========================================================================= */}
                {/* RIGHT COLUMN: ACTIVE CART & DISPENSING TOTALS (5 COLS) */}
                {/* ========================================================================= */}
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col h-full min-h-0 shadow-xs overflow-hidden">
                    {/* CART HEADER */}
                    <div className="pb-2.5 border-b border-slate-200 flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-2">
                            <ShoppingCartOutlined className="text-emerald-600 text-lg" />
                            <h3 className="text-slate-900 font-extrabold text-base sm:text-lg m-0">Current Order</h3>
                            <Tag color="green" className="font-mono font-bold text-sm m-0">
                                {cart.reduce((sum, item) => sum + item.quantity, 0)} items
                            </Tag>
                        </div>

                        <div className="flex items-center gap-1.5">
                            {heldCarts.length > 0 && (
                                <Button
                                    size="small"
                                    icon={<PauseCircleOutlined />}
                                    onClick={() => setIsHeldCartsDrawerOpen(true)}
                                    className="bg-amber-50 border-amber-300 text-amber-800 hover:text-amber-900 font-bold text-xs"
                                >
                                    Held ({heldCarts.length})
                                </Button>
                            )}

                            {cart.length > 0 && (
                                <>
                                    <Button
                                        size="small"
                                        onClick={() => setIsHoldModalOpen(true)}
                                        className="bg-slate-100 border-slate-300 text-slate-700 hover:text-slate-900 font-semibold text-xs"
                                    >
                                        Hold
                                    </Button>
                                    <Button
                                        size="small"
                                        danger
                                        icon={<DeleteOutlined />}
                                        onClick={clearCart}
                                        className="text-xs"
                                        title="Clear order"
                                    />
                                </>
                            )}
                        </div>
                    </div>

                    {/* CART ITEMS LIST */}
                    <div className="flex-1 min-h-0 overflow-y-auto py-2 space-y-2 pr-1">
                        {cart.length === 0 ? (
                            <div className="h-full flex flex-col items-center justify-center text-slate-400 py-8">
                                <ShoppingCartOutlined className="text-4xl text-slate-300 mb-2" />
                                <p className="text-sm font-bold text-slate-600 m-0">Order is empty</p>
                                <p className="text-xs text-slate-400 m-0 mt-0.5">Scan a barcode or click a unit price button to add items.</p>
                            </div>
                        ) : (
                            cart.map((item) => {
                                const discType = item.discount_type === 'fixed' ? 'fixed' : 'percent';
                                const discVal = Math.max(0, Number(item.discount_value || 0));
                                const manualDisc = computeItemManualDiscount(item);
                                const lineNet = Math.max(0, Number(item.subtotal) - manualDisc);
                                const isEditingDisc = editingDiscountCartId === item.cart_id;
                                const isEditingPrice = editingPriceCartId === item.cart_id;
                                const catalogPrice = Number(item.original_price ?? item.unit_price) || 0;
                                const isPriceOverridden =
                                    Math.round(Number(item.unit_price) * 100) !==
                                    Math.round(catalogPrice * 100);
                                const stockTotal = Number(
                                    item.product.total_stock_base ?? item.product.total_stock ?? 0,
                                );
                                const inCartBase = cart
                                    .filter((c) => c.product_id === item.product_id)
                                    .reduce((sum, c) => sum + c.quantity * Number(c.conversion_factor || 1), 0);
                                const stockLeft = Math.max(0, stockTotal - inCartBase);
                                const baseUnitCode =
                                    item.product.base_unit?.unit_of_measure?.short_code || 'pcs';
                                const commitPrice = () => {
                                    updateItemPrice(item.cart_id, priceDraft);
                                    setEditingPriceCartId(null);
                                };

                                return (
                                    <div
                                        key={item.cart_id}
                                        className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2"
                                    >
                                        <div className="flex items-center justify-between gap-2.5">
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <p className="font-extrabold text-slate-900 text-sm sm:text-base m-0 truncate">
                                                        {item.product.brand_name}
                                                    </p>
                                                    {item.requires_prescription && (
                                                        <Tag color="red" className="text-[11px] font-bold m-0 px-1 py-0">Rx</Tag>
                                                    )}
                                                </div>
                                                <div className="text-sm text-slate-600 flex flex-wrap items-center gap-1.5 mt-0.5">
                                                    {isPriceOverridden && (
                                                        <span className="font-mono text-sm text-slate-400 line-through">
                                                            ₱{catalogPrice.toFixed(2)}
                                                        </span>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (isEditingPrice) {
                                                                setEditingPriceCartId(null);
                                                            } else {
                                                                setPriceDraft(Number(item.unit_price));
                                                                setEditingPriceCartId(item.cart_id);
                                                            }
                                                        }}
                                                        title="Click to change price"
                                                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-base font-bold cursor-pointer border border-dashed transition-colors ${
                                                            isPriceOverridden
                                                                ? 'border-blue-300 bg-blue-50 text-blue-700 hover:border-blue-500'
                                                                : 'border-emerald-300 bg-white text-emerald-700 hover:border-emerald-500 hover:bg-emerald-50'
                                                        }`}
                                                    >
                                                        ₱{Number(item.unit_price).toFixed(2)}
                                                        <EditOutlined className="text-sm" />
                                                    </button>
                                                    {isPriceOverridden && (
                                                        <Tag color="blue" className="text-xs font-bold m-0 px-1.5 py-0.5">
                                                            Price Changed
                                                        </Tag>
                                                    )}
                                                    <span>/ {item.unit_of_measure?.name || 'Unit'}</span>
                                                    {Number(item.conversion_factor) > 1 && (
                                                        <span className="text-xs text-slate-500">
                                                            ({item.conversion_factor} pcs)
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="mt-1.5 flex items-center gap-1.5">
                                                    {manualDisc > 0 ? (
                                                        <div className="inline-flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-800">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setEditingDiscountCartId(
                                                                        isEditingDisc ? null : item.cart_id,
                                                                    )
                                                                }
                                                                className="inline-flex items-center gap-1 cursor-pointer"
                                                                title="Click to edit item discount"
                                                            >
                                                                <TagOutlined />
                                                                <span>
                                                                    {discType === 'percent'
                                                                        ? `-${discVal}% (-₱${manualDisc.toFixed(2)})`
                                                                        : `-₱${manualDisc.toFixed(2)}`}
                                                                </span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => clearItemDiscount(item.cart_id)}
                                                                className="ml-1 h-6 w-6 rounded flex items-center justify-center text-amber-700 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                                                title="Remove item discount"
                                                            >
                                                                <CloseOutlined className="text-sm" />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setEditingDiscountCartId(
                                                                    isEditingDisc ? null : item.cart_id,
                                                                )
                                                            }
                                                            className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-slate-400 bg-white px-3 py-1.5 text-sm font-bold text-slate-700 hover:border-emerald-500 hover:text-emerald-700 transition-colors cursor-pointer"
                                                        >
                                                            <TagOutlined className="text-sm" />
                                                            <span>+ Discount</span>
                                                        </button>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Quantity Stepper */}
                                            <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg p-1 shadow-2xs shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => updateQuantity(item.cart_id, -1)}
                                                    title="Decrease quantity"
                                                    className="h-9 w-9 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center text-base cursor-pointer"
                                                >
                                                    <MinusOutlined />
                                                </button>
                                                <input
                                                    type="text"
                                                    inputMode="numeric"
                                                    aria-label="Quantity"
                                                    title="Type a quantity, then press Enter"
                                                    value={qtyDrafts[item.cart_id] ?? String(item.quantity)}
                                                    onFocus={(e) => e.currentTarget.select()}
                                                    onChange={(e) => {
                                                        const digits = e.target.value.replace(/\D/g, '').slice(0, 5);
                                                        setQtyDrafts((prev) => ({ ...prev, [item.cart_id]: digits }));
                                                    }}
                                                    onBlur={() => commitQtyDraft(item.cart_id)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            // Moving focus blurs this input, which commits the draft
                                                            e.preventDefault();
                                                            searchInputRef.current?.focus();
                                                        } else if (e.key === 'Escape') {
                                                            e.preventDefault();
                                                            skipQtyCommitRef.current = true;
                                                            clearQtyDraft(item.cart_id);
                                                            searchInputRef.current?.focus();
                                                        }
                                                    }}
                                                    className="h-9 w-14 rounded-md border border-slate-200 bg-white text-center font-mono font-extrabold text-slate-900 text-lg outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => updateQuantity(item.cart_id, 1)}
                                                    title="Increase quantity"
                                                    className="h-9 w-9 rounded-md bg-slate-100 hover:bg-emerald-100 hover:text-emerald-700 text-slate-700 flex items-center justify-center text-base cursor-pointer"
                                                >
                                                    <PlusOutlined />
                                                </button>
                                            </div>

                                            {/* Line Total */}
                                            <div className="text-right shrink-0 min-w-24">
                                                <p
                                                    className={`font-mono text-sm font-bold m-0 leading-tight whitespace-nowrap px-1.5 py-0.5 rounded-md inline-block border ${
                                                        stockLeft <= 0
                                                            ? 'bg-red-50 text-red-700 border-red-200'
                                                            : stockLeft <= 20
                                                              ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                    }`}
                                                    title="Stock remaining after this order"
                                                >
                                                    Stock: <span className="font-extrabold">{stockLeft}</span>{' '}
                                                    <span className="text-xs font-semibold">{baseUnitCode}</span>
                                                </p>
                                                {manualDisc > 0 ? (
                                                    <>
                                                        <p className="font-mono text-xs text-slate-400 line-through m-0 leading-tight mt-0.5">
                                                            ₱{Number(item.subtotal).toFixed(2)}
                                                        </p>
                                                        <p className="font-mono font-extrabold text-emerald-700 text-base sm:text-lg m-0 leading-tight">
                                                            ₱{lineNet.toFixed(2)}
                                                        </p>
                                                    </>
                                                ) : (
                                                    <p className="font-mono font-extrabold text-slate-900 text-base sm:text-lg m-0 leading-tight mt-0.5">
                                                        ₱{Number(item.subtotal).toFixed(2)}
                                                    </p>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => removeFromCart(item.cart_id)}
                                                    className="text-xs font-semibold text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                                                >
                                                    Remove
                                                </button>
                                            </div>
                                        </div>

                                        {/* Inline Price Override Editor */}
                                        {isEditingPrice && (
                                            <div className="rounded-lg border border-blue-200 bg-white p-2.5 space-y-2">
                                                <div className="flex items-center justify-between text-sm">
                                                    <span className="font-bold text-slate-700">
                                                        Change Price / {item.unit_of_measure?.name || 'Unit'}
                                                    </span>
                                                    <span className="text-slate-500">
                                                        Regular: <span className="font-mono font-semibold">₱{catalogPrice.toFixed(2)}</span>
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <InputNumber
                                                        size="large"
                                                        min={0.01}
                                                        step={1}
                                                        precision={2}
                                                        prefix="₱"
                                                        value={priceDraft ?? undefined}
                                                        onChange={(val) =>
                                                            setPriceDraft(val === null ? null : Number(val))
                                                        }
                                                        onPressEnter={commitPrice}
                                                        className="flex-1 font-mono font-bold"
                                                        autoFocus
                                                    />
                                                    <Button
                                                        size="large"
                                                        type="primary"
                                                        onClick={commitPrice}
                                                        disabled={!priceDraft || priceDraft <= 0}
                                                        className="bg-blue-600 hover:bg-blue-500 font-bold text-sm"
                                                    >
                                                        Apply
                                                    </Button>
                                                    <Button
                                                        size="large"
                                                        onClick={() => setEditingPriceCartId(null)}
                                                        className="text-sm"
                                                    >
                                                        Cancel
                                                    </Button>
                                                </div>
                                                {isPriceOverridden && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            updateItemPrice(item.cart_id, null);
                                                            setEditingPriceCartId(null);
                                                        }}
                                                        className="text-sm font-semibold text-red-600 hover:text-red-700 cursor-pointer"
                                                    >
                                                        Reset to regular price (₱{catalogPrice.toFixed(2)})
                                                    </button>
                                                )}
                                            </div>
                                        )}

                                        {/* Inline Per-Product Discount Editor */}
                                        {isEditingDisc && (
                                            <div className="rounded-lg border border-emerald-200 bg-white p-2.5 space-y-2">
                                                <div className="flex items-center gap-1.5">
                                                    <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-sm font-bold shrink-0">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                updateItemDiscount(item.cart_id, 'percent', discVal)
                                                            }
                                                            className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                                                                discType === 'percent'
                                                                    ? 'bg-emerald-600 text-white'
                                                                    : 'text-slate-600 hover:text-slate-900'
                                                            }`}
                                                        >
                                                            % Percent
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                updateItemDiscount(item.cart_id, 'fixed', discVal)
                                                            }
                                                            className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                                                                discType === 'fixed'
                                                                    ? 'bg-emerald-600 text-white'
                                                                    : 'text-slate-600 hover:text-slate-900'
                                                            }`}
                                                        >
                                                            ₱ Fixed
                                                        </button>
                                                    </div>

                                                    <InputNumber
                                                        size="large"
                                                        min={0}
                                                        max={discType === 'percent' ? 100 : Number(item.subtotal)}
                                                        step={discType === 'percent' ? 1 : 1}
                                                        precision={2}
                                                        prefix={discType === 'fixed' ? '₱' : undefined}
                                                        suffix={discType === 'percent' ? '%' : undefined}
                                                        value={discVal}
                                                        onChange={(val) =>
                                                            updateItemDiscount(
                                                                item.cart_id,
                                                                discType,
                                                                Number(val ?? 0),
                                                            )
                                                        }
                                                        onPressEnter={() => setEditingDiscountCartId(null)}
                                                        className="flex-1 font-mono font-bold"
                                                        autoFocus
                                                    />

                                                    <Button
                                                        size="large"
                                                        type="primary"
                                                        onClick={() => setEditingDiscountCartId(null)}
                                                        className="bg-emerald-600 hover:bg-emerald-500 font-bold text-sm"
                                                    >
                                                        Done
                                                    </Button>
                                                </div>

                                                <div className="flex flex-wrap items-center justify-between gap-1">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        {(discType === 'percent'
                                                            ? [5, 10, 15, 20, 50]
                                                            : [5, 10, 15, 20, 50, 100]
                                                        ).map((preset) => {
                                                            const exceedsLine =
                                                                discType === 'fixed' &&
                                                                preset > Number(item.subtotal || 0);
                                                            const isActive = discVal === preset;
                                                            return (
                                                                <button
                                                                    key={preset}
                                                                    type="button"
                                                                    disabled={exceedsLine}
                                                                    title={
                                                                        exceedsLine
                                                                            ? `Exceeds line total (₱${Number(item.subtotal || 0).toFixed(2)})`
                                                                            : undefined
                                                                    }
                                                                    onClick={() =>
                                                                        updateItemDiscount(
                                                                            item.cart_id,
                                                                            discType,
                                                                            preset,
                                                                        )
                                                                    }
                                                                    className={`rounded-md border px-3 py-1.5 font-mono text-sm font-bold ${
                                                                        exceedsLine
                                                                            ? 'border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed'
                                                                            : isActive
                                                                              ? 'border-emerald-500 bg-emerald-600 text-white cursor-pointer'
                                                                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-emerald-50 hover:border-emerald-300 cursor-pointer'
                                                                    }`}
                                                                >
                                                                    {discType === 'percent' ? `${preset}%` : `₱${preset}`}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>

                                                    {discVal > 0 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => clearItemDiscount(item.cart_id)}
                                                            className="text-sm font-semibold text-red-600 hover:text-red-700 cursor-pointer"
                                                        >
                                                            Clear
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {/* DISCOUNT & TOTALS FOOTER */}
                    <div className="pt-2.5 border-t border-slate-200 space-y-2 shrink-0">
                        {/* All-Items Discount (% Default / ₱ Price) */}
                        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-2 space-y-1.5">
                            {calculation.allItemsDiscountAmount > 0 && !isOrderDiscountOpen ? (
                                <div className="flex items-center justify-between w-full text-xs">
                                    <button
                                        type="button"
                                        onClick={() => setIsOrderDiscountOpen(true)}
                                        className="flex items-center gap-1.5 text-amber-900 font-bold cursor-pointer"
                                        title="Click to edit all-items discount"
                                    >
                                        <TagOutlined className="text-amber-600" />
                                        <span>
                                            All-Items Discount:{' '}
                                            {orderDiscountType === 'percent'
                                                ? `-${orderDiscountValue}% (-₱${calculation.allItemsDiscountAmount.toFixed(2)})`
                                                : `-₱${calculation.allItemsDiscountAmount.toFixed(2)}`}
                                        </span>
                                    </button>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setIsOrderDiscountOpen(true)}
                                            className="text-xs text-amber-700 hover:text-amber-900 font-semibold cursor-pointer"
                                        >
                                            Edit
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setOrderDiscountValue(0);
                                                setOrderDiscountType('percent');
                                                setIsOrderDiscountOpen(false);
                                            }}
                                            className="text-xs text-red-600 hover:text-red-700 font-bold cursor-pointer"
                                        >
                                            Remove
                                        </button>
                                    </div>
                                </div>
                            ) : !isOrderDiscountOpen ? (
                                <Button
                                    type="dashed"
                                    size="small"
                                    icon={<TagOutlined />}
                                    disabled={cart.length === 0}
                                    onClick={() => setIsOrderDiscountOpen(true)}
                                    className="w-full bg-white border-amber-300 text-amber-800 hover:text-amber-950 hover:border-amber-500 font-bold text-xs h-7"
                                >
                                    Apply Discount to All Items (% or ₱ Price)
                                </Button>
                            ) : (
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between text-[11px] font-bold text-amber-900">
                                        <span className="flex items-center gap-1">
                                            <TagOutlined className="text-amber-600" />
                                            <span>Discount All Items</span>
                                        </span>
                                        {calculation.allItemsDiscountAmount > 0 && (
                                            <span className="font-mono text-emerald-700">
                                                -₱{calculation.allItemsDiscountAmount.toFixed(2)}
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setOrderDiscountType('percent');
                                                    setOrderDiscountValue((prev) =>
                                                        Math.min(100, Math.max(0, prev)),
                                                    );
                                                }}
                                                className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                                                    orderDiscountType === 'percent'
                                                        ? 'bg-emerald-600 text-white'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                % Percent
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setOrderDiscountType('fixed');
                                                    setOrderDiscountValue((prev) =>
                                                        Math.min(
                                                            calculation.orderEligibleBase,
                                                            Math.max(0, prev),
                                                        ),
                                                    );
                                                }}
                                                className={`px-2 py-0.5 rounded-md cursor-pointer transition-colors ${
                                                    orderDiscountType === 'fixed'
                                                        ? 'bg-emerald-600 text-white'
                                                        : 'text-slate-600 hover:text-slate-900'
                                                }`}
                                            >
                                                ₱ Price
                                            </button>
                                        </div>

                                        <InputNumber
                                            size="small"
                                            min={0}
                                            max={
                                                orderDiscountType === 'percent'
                                                    ? 100
                                                    : calculation.orderEligibleBase
                                            }
                                            step={1}
                                            precision={2}
                                            prefix={orderDiscountType === 'fixed' ? '₱' : undefined}
                                            suffix={orderDiscountType === 'percent' ? '%' : undefined}
                                            value={orderDiscountValue}
                                            onChange={(val) => {
                                                const raw = Math.max(0, Number(val ?? 0));
                                                const clamped =
                                                    orderDiscountType === 'percent'
                                                        ? Math.min(100, raw)
                                                        : Math.min(calculation.orderEligibleBase, raw);
                                                setOrderDiscountValue(Math.round(clamped * 100) / 100);
                                            }}
                                            onPressEnter={() => setIsOrderDiscountOpen(false)}
                                            className="flex-1 font-mono font-bold"
                                            autoFocus
                                        />

                                        <Button
                                            size="small"
                                            type="primary"
                                            onClick={() => setIsOrderDiscountOpen(false)}
                                            className="bg-emerald-600 hover:bg-emerald-500 font-bold text-[11px]"
                                        >
                                            Done
                                        </Button>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-1">
                                        <div className="flex flex-wrap items-center gap-1">
                                            {(orderDiscountType === 'percent'
                                                ? [5, 10, 15, 20, 50]
                                                : [5, 10, 15, 20, 50, 100, 200].filter(
                                                      (amt) => amt <= calculation.orderEligibleBase,
                                                  )
                                            ).map((preset) => (
                                                <button
                                                    key={preset}
                                                    type="button"
                                                    onClick={() => setOrderDiscountValue(preset)}
                                                    className="rounded border border-amber-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 cursor-pointer"
                                                >
                                                    {orderDiscountType === 'percent'
                                                        ? `${preset}%`
                                                        : `₱${preset}`}
                                                </button>
                                            ))}
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => {
                                                setOrderDiscountValue(0);
                                                setOrderDiscountType('percent');
                                                setIsOrderDiscountOpen(false);
                                            }}
                                            className="text-[10.5px] font-semibold text-red-600 hover:text-red-700 cursor-pointer"
                                        >
                                            Clear
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Senior / PWD Discount Button or Applied Tag */}
                        <div className="flex items-center justify-between bg-purple-50/70 p-2 rounded-xl border border-purple-200">
                            {currentDiscount ? (
                                <div className="flex items-center justify-between w-full">
                                    <div className="flex items-center gap-1.5 text-xs text-purple-900">
                                        <IdcardOutlined className="text-purple-600" />
                                        <span className="font-bold">{currentDiscount.name} Applied</span>
                                        {customerDetails.idNumber && (
                                            <span className="text-[11px] text-purple-700">({customerDetails.idNumber})</span>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSelectedDiscountId(null);
                                            setCustomerDetails({ name: '', idNumber: '', bookletNumber: '' });
                                        }}
                                        className="text-xs text-red-600 hover:text-red-700 font-bold cursor-pointer"
                                    >
                                        Remove
                                    </button>
                                </div>
                            ) : (
                                <Button
                                    type="dashed"
                                    size="small"
                                    icon={<IdcardOutlined />}
                                    disabled={cart.length === 0}
                                    onClick={() => setIsDiscountModalOpen(true)}
                                    className="w-full bg-white border-purple-300 text-purple-700 hover:text-purple-900 hover:border-purple-500 font-bold text-xs h-7"
                                >
                                    Apply Senior Citizen / PWD 20% Discount (RA 9994/10754)
                                </Button>
                            )}
                        </div>

                        {/* Breakdown Summary */}
                        <div className="space-y-1 text-xs">
                            <div className="flex justify-between text-slate-600 font-medium">
                                <span>Gross Subtotal:</span>
                                <span className="font-mono font-semibold text-slate-800">₱{calculation.grossSubtotal.toFixed(2)}</span>
                            </div>

                            {calculation.itemDiscountAmount > 0 && (
                                <div className="flex justify-between text-amber-700 font-bold">
                                    <span>Less Item Discount(s):</span>
                                    <span className="font-mono">-₱{calculation.itemDiscountAmount.toFixed(2)}</span>
                                </div>
                            )}

                            {calculation.allItemsDiscountAmount > 0 && (
                                <div className="flex justify-between text-amber-700 font-bold">
                                    <span>
                                        {orderDiscountType === 'percent'
                                            ? `Less All-Items Discount (${orderDiscountValue}%):`
                                            : 'Less All-Items Discount:'}
                                    </span>
                                    <span className="font-mono">-₱{calculation.allItemsDiscountAmount.toFixed(2)}</span>
                                </div>
                            )}

                            {calculation.vatReliefAmount > 0 && (
                                <div className="flex justify-between text-blue-600 font-semibold">
                                    <span>Less 12% VAT Exemption:</span>
                                    <span className="font-mono">-₱{calculation.vatReliefAmount.toFixed(2)}</span>
                                </div>
                            )}

                            {calculation.orderDiscountAmount > 0 && (
                                <div className="flex justify-between text-emerald-700 font-bold">
                                    <span>
                                        {currentDiscount?.is_statutory
                                            ? 'Less 20% SC/PWD Discount:'
                                            : `Less ${currentDiscount?.name || 'Promo'} Discount:`}
                                    </span>
                                    <span className="font-mono">-₱{calculation.orderDiscountAmount.toFixed(2)}</span>
                                </div>
                            )}

                            {/* Grand Total */}
                            <div className="flex justify-between items-baseline px-3 py-2 bg-emerald-50/80 border border-emerald-200 rounded-xl mt-1">
                                <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">Total Amount:</span>
                                <span className="text-xl sm:text-2xl font-mono font-extrabold text-emerald-700">
                                    ₱{calculation.netTotal.toFixed(2)}
                                </span>
                            </div>

                            {/* Exchange: return credit applied to this sale */}
                            {exchangeDraft && (
                                <div
                                    className={`mt-1 rounded-xl border px-3 py-2 ${
                                        exchangeShortfall ? 'border-red-300 bg-red-50' : 'border-blue-200 bg-blue-50'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-bold text-blue-800">
                                            <SwapOutlined className="mr-1" />
                                            Exchange for {exchangeDraft.invoice_number}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={cancelExchange}
                                            className="cursor-pointer border-0 bg-transparent p-0 text-[11px] font-semibold text-red-600 hover:underline"
                                        >
                                            Cancel exchange
                                        </button>
                                    </div>
                                    <p className="m-0 truncate text-[11px] text-slate-600">
                                        Returning:{' '}
                                        {exchangeDraft.items
                                            .map((i) => `${i.quantity}× ${i.name}${i.disposition === 'waste' ? ' (waste)' : ''}`)
                                            .join(', ')}
                                    </p>
                                    <div className="flex justify-between text-xs font-semibold text-blue-700">
                                        <span>Less return credit:</span>
                                        <span className="font-mono">-₱{exchangeCredit.toFixed(2)}</span>
                                    </div>
                                    <div className="flex justify-between text-sm font-extrabold text-slate-900">
                                        <span>Amount due:</span>
                                        <span className="font-mono">₱{amountDue.toFixed(2)}</span>
                                    </div>
                                    {exchangeShortfall && (
                                        <p className="m-0 text-[11px] font-bold text-red-600">
                                            Add ₱{(exchangeCredit - calculation.netTotal).toFixed(2)} more in items to
                                            cover the return credit.
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* CHECKOUT BUTTON */}
                        {(!shift || shift.status !== 'open') ? (
                            <Button
                                type="primary"
                                size="large"
                                onClick={() => {
                                    router.post('/cashier/shifts/open', {
                                        opening_float: 2000,
                                        device_terminal_id: 'TERM-01',
                                        notes: 'Active register shift opened',
                                    }, {
                                        onSuccess: () => {
                                            message.success('Shift opened with ₱2,000 float! You can now checkout.');
                                        },
                                        onError: (err) => {
                                            message.error(Object.values(err)[0] as string || 'Failed to open shift');
                                        }
                                    });
                                }}
                                className="w-full h-11 bg-amber-600 hover:bg-amber-500 border-none font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow-sm"
                            >
                                <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                                <span>Click to Open Shift & Enable Checkout</span>
                            </Button>
                        ) : (
                            <Button
                                type="primary"
                                size="large"
                                disabled={cart.length === 0}
                                onClick={handleOpenCheckout}
                                className={`w-full h-12 font-extrabold text-sm sm:text-base rounded-xl flex items-center justify-center gap-2 border-none ${
                                    cart.length === 0
                                        ? 'bg-slate-200 text-slate-400'
                                        : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                                }`}
                            >
                                <span>Pay & Dispense (F9)</span>
                                <span className="font-mono">₱{amountDue.toFixed(2)}</span>
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            {/* ========================================================================= */}
            {/* MODAL 1: CHECKOUT & PAYMENT */}
            {/* ========================================================================= */}
            <Modal
                title={
                    <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                        <DollarOutlined className="text-emerald-600" />
                        <span>POS Checkout & Payment</span>
                    </div>
                }
                open={isCheckoutModalOpen}
                onCancel={() => setIsCheckoutModalOpen(false)}
                footer={null}
                width={620}
                destroyOnClose
            >
                {exchangeDraft && (
                    <div
                        className={`mb-3 rounded-2xl border p-3 text-sm ${
                            exchangeShortfall ? 'border-red-300 bg-red-50' : 'border-blue-200 bg-blue-50'
                        }`}
                    >
                        <div className="flex justify-between">
                            <span className="text-slate-600">New items total:</span>
                            <span className="font-mono font-semibold">₱{calculation.netTotal.toFixed(2)}</span>
                        </div>
                        <div className="flex justify-between font-semibold text-blue-700">
                            <span>Less return credit ({exchangeDraft.invoice_number}):</span>
                            <span className="font-mono">-₱{exchangeCredit.toFixed(2)}</span>
                        </div>
                        {exchangeShortfall && (
                            <p className="m-0 mt-1 font-bold text-red-600">
                                New items must be at least ₱{exchangeCredit.toFixed(2)}. Add ₱
                                {(exchangeCredit - calculation.netTotal).toFixed(2)} more.
                            </p>
                        )}
                    </div>
                )}

                <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 mb-4 flex items-center justify-between">
                    <div>
                        <p className="text-xs text-slate-500 m-0">
                            {exchangeDraft ? 'Amount Due (after return credit):' : 'Total Net Amount Payable:'}
                        </p>
                        <p className="text-3xl font-extrabold font-mono text-emerald-600 m-0">
                            ₱{amountDue.toFixed(2)}
                        </p>
                    </div>
                    {(currentDiscount || calculation.discountAmount > 0) && (
                        <div className="text-right">
                            {currentDiscount ? (
                                <Tag color="purple" className="font-bold m-0">{currentDiscount.name}</Tag>
                            ) : (
                                <Tag color="gold" className="font-bold m-0">Item Discount Applied</Tag>
                            )}
                            <p className="text-[11px] text-slate-500 m-0 mt-0.5">
                                Total Savings: ₱{(calculation.vatReliefAmount + calculation.discountAmount).toFixed(2)}
                            </p>
                        </div>
                    )}
                </div>

                <Form form={checkoutForm} layout="vertical" onFinish={handleCheckoutSubmit}>
                    {/* Payment Method Selector */}
                    <div className="mb-4">
                        <label className="block text-xs font-semibold text-slate-700 mb-2">Select Payment Method</label>
                        <div className="grid grid-cols-4 gap-2">
                            {[
                                { key: 'cash', label: 'Cash', icon: <DollarOutlined /> },
                                { key: 'gcash', label: 'GCash', icon: <MobileOutlined /> },
                                { key: 'maya', label: 'Maya', icon: <MobileOutlined /> },
                                { key: 'card', label: 'Debit/Card', icon: <CreditCardOutlined /> },
                            ].map((method) => (
                                <button
                                    key={method.key}
                                    type="button"
                                    onClick={() => setPaymentMethod(method.key as any)}
                                    className={`py-2 px-1 rounded-xl border text-center font-bold text-xs flex flex-col items-center gap-1 transition-all ${
                                        paymentMethod === method.key
                                            ? 'bg-emerald-50 border-emerald-500 text-emerald-700 shadow-xs'
                                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                                    }`}
                                >
                                    <span className="text-base">{method.icon}</span>
                                    <span>{method.label}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Cash Tender & Quick Buttons */}
                    {paymentMethod === 'cash' ? (
                        <div className="space-y-3 mb-4 bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200">
                            {/* Full Width Cash Tendered Input */}
                            <Form.Item
                                name="paid_amount"
                                label={
                                    <div className="flex items-center justify-between w-full">
                                        <span className="font-bold text-slate-800 text-sm">
                                            Cash Received / Tendered (₱ PHP)
                                        </span>
                                        {tenderedCash !== null && tenderedCash > 0 && tenderedCash < amountDue && (
                                            <span className="text-xs font-bold text-red-500">
                                                Short by ₱{(amountDue - tenderedCash).toFixed(2)}
                                            </span>
                                        )}
                                    </div>
                                }
                                rules={[{ required: true, message: 'Please enter cash tendered' }]}
                                className="mb-3! w-full"
                            >
                                <InputNumber
                                    min={0}
                                    step={1}
                                    precision={2}
                                    prefix={<span className="text-emerald-600 font-extrabold text-2xl mr-2 select-none">₱</span>}
                                    size="large"
                                    style={{ width: '100%' }}
                                    value={tenderedCash ?? undefined}
                                    placeholder="0.00"
                                    onFocus={(e) => e.target.select()}
                                    onClick={(e: any) => e.target.select()}
                                    onChange={(val) => {
                                        const num = val !== null && val !== undefined ? Number(val) : null;
                                        setTenderedCash(num);
                                        checkoutForm.setFieldsValue({ paid_amount: num ?? undefined });
                                    }}
                                    className="w-full text-2xl sm:text-3xl font-extrabold font-mono h-14 sm:h-16 flex items-center rounded-2xl shadow-inner border-slate-300"
                                    autoFocus
                                />
                            </Form.Item>

                            {/* Denomination Controls Header */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">Philippine Bills & Coins:</span>
                                    <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-[11px] font-bold">
                                        <button
                                            type="button"
                                            onClick={() => setTenderMode('set')}
                                            className={`px-2 py-0.5 rounded-md transition-all ${
                                                tenderMode === 'set'
                                                    ? 'bg-white text-slate-900 shadow-xs'
                                                    : 'text-slate-500 hover:text-slate-900'
                                            }`}
                                        >
                                            Set Bill
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setTenderMode('add')}
                                            className={`px-2 py-0.5 rounded-md transition-all ${
                                                tenderMode === 'add'
                                                    ? 'bg-emerald-600 text-white shadow-xs'
                                                    : 'text-slate-500 hover:text-slate-900'
                                            }`}
                                        >
                                            + Add Up
                                        </button>
                                    </div>
                                </div>

                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setTenderedCash(amountDue);
                                            checkoutForm.setFieldsValue({ paid_amount: amountDue });
                                        }}
                                        className="px-2.5 py-1 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-xs flex items-center gap-1 active:scale-95"
                                    >
                                        <span>⚡ Exact</span>
                                        <span className="font-mono">₱{amountDue.toFixed(2)}</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setTenderedCash(null);
                                            checkoutForm.setFieldsValue({ paid_amount: undefined });
                                        }}
                                        className="px-2.5 py-1 text-xs font-bold rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 transition-colors active:scale-95"
                                    >
                                        Reset (₱0)
                                    </button>
                                </div>
                            </div>

                            {/* Denomination Buttons Grid */}
                            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                                {[
                                    { value: 10, label: '₱10', note: 'Coin', activeClass: 'bg-slate-800 text-white border-slate-900 ring-2 ring-slate-400 shadow-sm font-black', inactiveClass: 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300 font-bold' },
                                    { value: 20, label: '₱20', note: 'Orange', activeClass: 'bg-orange-500 text-white border-orange-600 ring-2 ring-orange-300 shadow-sm font-black', inactiveClass: 'bg-orange-50 hover:bg-orange-100 text-orange-900 border-orange-300 font-bold' },
                                    { value: 50, label: '₱50', note: 'Red', activeClass: 'bg-rose-500 text-white border-rose-600 ring-2 ring-rose-300 shadow-sm font-black', inactiveClass: 'bg-rose-50 hover:bg-rose-100 text-rose-900 border-rose-300 font-bold' },
                                    { value: 100, label: '₱100', note: 'Violet', activeClass: 'bg-purple-600 text-white border-purple-700 ring-2 ring-purple-300 shadow-sm font-black', inactiveClass: 'bg-purple-50 hover:bg-purple-100 text-purple-900 border-purple-300 font-bold' },
                                    { value: 200, label: '₱200', note: 'Green', activeClass: 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-300 shadow-sm font-black', inactiveClass: 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300 font-bold' },
                                    { value: 500, label: '₱500', note: 'Yellow', activeClass: 'bg-amber-400 text-slate-950 border-amber-500 ring-2 ring-amber-300 shadow-sm font-black', inactiveClass: 'bg-amber-100/90 hover:bg-amber-200 text-amber-950 border-amber-300 font-bold' },
                                    { value: 1000, label: '₱1,000', note: 'Blue', activeClass: 'bg-blue-600 text-white border-blue-700 ring-2 ring-blue-300 shadow-sm font-black', inactiveClass: 'bg-blue-50 hover:bg-blue-100 text-blue-900 border-blue-300 font-bold' },
                                ].map((denom) => {
                                    const isHighlighted = tenderedCash !== null && tenderedCash === denom.value;
                                    return (
                                        <button
                                            key={denom.value}
                                            type="button"
                                            onClick={() => {
                                                const nextVal = tenderMode === 'add' ? ((tenderedCash ?? 0) + denom.value) : denom.value;
                                                setTenderedCash(nextVal);
                                                checkoutForm.setFieldsValue({ paid_amount: nextVal });
                                            }}
                                            className={`h-12 rounded-xl border flex flex-col items-center justify-center transition-all cursor-pointer active:scale-95 ${
                                                isHighlighted ? denom.activeClass : denom.inactiveClass
                                            }`}
                                        >
                                            <span className="text-sm font-mono leading-tight">{denom.label}</span>
                                            <span className="text-[10px] opacity-75 uppercase leading-tight font-sans">{denom.note}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Change Due Display */}
                            {(() => {
                                const currentCash = tenderedCash ?? 0;
                                const isSufficient = tenderedCash !== null && currentCash >= amountDue;
                                const isExact = tenderedCash !== null && currentCash === amountDue;

                                return (
                                    <div className="p-3.5 rounded-2xl border transition-all flex items-center justify-between mt-3 bg-white border-slate-200 shadow-xs">
                                        <div>
                                            <p className="text-xs font-semibold text-slate-500 m-0">
                                                {isSufficient
                                                    ? 'Change Due to Customer:'
                                                    : tenderedCash !== null && currentCash > 0
                                                    ? 'Remaining Amount Due:'
                                                    : 'Total Amount to Pay:'}
                                            </p>
                                            <p
                                                className={`text-2xl sm:text-3xl font-mono font-extrabold m-0 ${
                                                    isSufficient
                                                        ? 'text-emerald-600'
                                                        : tenderedCash !== null && currentCash > 0
                                                        ? 'text-amber-600'
                                                        : 'text-slate-800'
                                                }`}
                                            >
                                                ₱{tenderedCash !== null ? Math.abs(currentCash - amountDue).toFixed(2) : amountDue.toFixed(2)}
                                            </p>
                                        </div>

                                        {isSufficient ? (
                                            <Tag color="success" className="font-bold text-xs px-2.5 py-1 m-0">
                                                {isExact ? 'Exact Payment' : '✓ Change Ready'}
                                            </Tag>
                                        ) : (
                                            <Tag color="warning" className="font-bold text-xs px-2.5 py-1 m-0">
                                                {tenderedCash === null || currentCash === 0 ? 'Enter Cash Tendered' : 'Insufficient Amount'}
                                            </Tag>
                                        )}
                                    </div>
                                );
                            })()}
                        </div>
                    ) : (
                        <Form.Item
                            name="payment_reference"
                            label={
                                <span className="font-semibold text-slate-700">
                                    {paymentMethod.toUpperCase()} Reference / Approval Code{' '}
                                    <span className="font-normal text-slate-400">(optional)</span>
                                </span>
                            }
                        >
                            <Input
                                allowClear
                                placeholder={`e.g. ${
                                    paymentMethod === 'gcash' ? 'GCash' : paymentMethod === 'maya' ? 'Maya' : 'Card'
                                } Ref # 123456789`}
                            />
                        </Form.Item>
                    )}

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                        <Button onClick={() => setIsCheckoutModalOpen(false)}>Cancel</Button>
                        <Button
                            type="primary"
                            htmlType="submit"
                            disabled={checkoutBlocked}
                            loading={isSubmittingCheckout}
                            className={`font-bold px-6 h-11 text-sm sm:text-base rounded-xl transition-all ${
                                checkoutBlocked
                                    ? 'bg-slate-300 text-slate-500 cursor-not-allowed border-none'
                                    : 'bg-emerald-600 hover:bg-emerald-500 shadow-md shadow-emerald-950/20'
                            }`}
                        >
                            Complete & Print Receipt (F9)
                        </Button>
                    </div>
                </Form>
            </Modal>

            {/* ========================================================================= */}
            {/* MODAL 2: SENIOR CITIZEN / PWD DISCOUNT FORM */}
            {/* ========================================================================= */}
            <Modal
                title={
                    <div className="flex items-center gap-2 text-purple-700 font-bold">
                        <IdcardOutlined />
                        <span>Apply Philippine Statutory Benefit (RA 9994 / RA 10754)</span>
                    </div>
                }
                open={isDiscountModalOpen}
                onCancel={() => setIsDiscountModalOpen(false)}
                footer={null}
                destroyOnClose
            >
                <div className="text-xs text-slate-500 mb-4">
                    Applies 20% statutory discount and removes 12% VAT strictly on medicines and medical supplies. Groceries remain at standard retail prices.
                </div>

                <Form
                    form={discountForm}
                    layout="vertical"
                    initialValues={{ discount_type_id: discountTypes[0]?.id }}
                    onFinish={(values) => {
                        setSelectedDiscountId(values.discount_type_id);
                        setCustomerDetails({
                            name: values.customer_name,
                            idNumber: values.customer_id_number,
                            bookletNumber: values.customer_booklet_number || '',
                        });
                        setIsDiscountModalOpen(false);
                        message.success('Statutory discount applied.');
                    }}
                >
                    <Form.Item
                        name="discount_type_id"
                        label={<span className="font-semibold text-slate-700">Select Statutory Benefit</span>}
                        rules={[{ required: true }]}
                    >
                        <Radio.Group className="flex flex-col gap-2">
                            {discountTypes
                                .filter((d) => d.is_statutory)
                                .map((disc) => (
                                    <Radio key={disc.id} value={disc.id} className="text-xs">
                                        <span className="font-bold">{disc.name}</span>
                                        <span className="text-slate-500 ml-1">({disc.legal_basis || 'Statutory'})</span>
                                    </Radio>
                                ))}
                        </Radio.Group>
                    </Form.Item>

                    <Form.Item
                        name="customer_name"
                        label={<span className="font-semibold text-slate-700">Beneficiary Customer Name</span>}
                        rules={[{ required: true, message: 'Please enter cardholder name' }]}
                    >
                        <Input placeholder="e.g. Roberto Gomez" />
                    </Form.Item>

                    <div className="grid grid-cols-2 gap-2">
                        <Form.Item
                            name="customer_id_number"
                            label={<span className="font-semibold text-slate-700">OSCA / PWD ID Number</span>}
                            rules={[{ required: true, message: 'Please enter ID number' }]}
                        >
                            <Input placeholder="e.g. SC-NCR-2024-8849" />
                        </Form.Item>

                        <Form.Item
                            name="customer_booklet_number"
                            label={<span className="font-semibold text-slate-700">Purchase Booklet No.</span>}
                        >
                            <Input placeholder="Booklet Page/Ref" />
                        </Form.Item>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                        <Button onClick={() => setIsDiscountModalOpen(false)}>Cancel</Button>
                        <Button type="primary" htmlType="submit" className="bg-purple-600 hover:bg-purple-500 font-bold">
                            Apply 20% Discount & VAT Relief
                        </Button>
                    </div>
                </Form>
            </Modal>

            {/* ========================================================================= */}
            {/* MODAL 3: HOLD CART PROMPT */}
            {/* ========================================================================= */}
            <Modal
                title="Hold / Park Current Cart"
                open={isHoldModalOpen}
                onCancel={() => setIsHoldModalOpen(false)}
                footer={null}
                destroyOnClose
            >
                <div className="text-xs text-slate-500 mb-3">
                    Park this transaction temporarily to attend to another customer while the patient is consulting the pharmacist.
                </div>

                <Form form={holdForm} layout="vertical" onFinish={handleHoldCart}>
                    <Form.Item
                        name="cart_reference"
                        label="Reference Tag / Customer Name"
                        rules={[{ required: true, message: 'Please give a reference tag' }]}
                    >
                        <Input placeholder="e.g. Patient consulting Dr. Maria / Looking for vitamins" />
                    </Form.Item>

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                        <Button onClick={() => setIsHoldModalOpen(false)}>Cancel</Button>
                        <Button type="primary" htmlType="submit" className="bg-emerald-600 hover:bg-emerald-500 font-bold">
                            Park Cart
                        </Button>
                    </div>
                </Form>
            </Modal>

            {/* ========================================================================= */}
            {/* DRAWER: RECALL HELD CARTS */}
            {/* ========================================================================= */}
            <Drawer
                title="Parked / Held Carts"
                placement="right"
                onClose={() => setIsHeldCartsDrawerOpen(false)}
                open={isHeldCartsDrawerOpen}
            >
                {heldCarts.length === 0 ? (
                    <Empty description="No parked carts" />
                ) : (
                    <div className="space-y-3">
                        {heldCarts.map((held) => {
                            const itemsList = Array.isArray(held.cart_data) ? held.cart_data : [];
                            const totalQty = itemsList.reduce((sum, it: any) => sum + (Number(it?.quantity) || 0), 0);

                            return (
                                <div
                                    key={held.id}
                                    className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-slate-900 text-sm truncate">
                                            {held.cart_reference}
                                        </span>
                                        <Tag color="green" className="font-mono font-bold m-0 shrink-0">
                                            {totalQty || itemsList.length} items
                                        </Tag>
                                    </div>

                                    {itemsList.length > 0 && (
                                        <div className="text-xs text-slate-600 space-y-0.5 bg-white p-2 rounded-lg border border-slate-200/80 max-h-28 overflow-y-auto">
                                            {itemsList.map((it: any, idx: number) => (
                                                <div key={idx} className="flex items-center justify-between gap-2">
                                                    <span className="truncate font-medium text-slate-700">
                                                        {it?.product?.brand_name || 'Item'} ({it?.unit_of_measure?.name || 'Unit'})
                                                    </span>
                                                    <span className="font-mono font-semibold text-slate-800 shrink-0">
                                                        ×{Number(it?.quantity) || 1}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    <div className="flex items-center justify-between pt-1">
                                        <span className="text-[11px] text-slate-500">
                                            Parked: {held.created_at ? new Date(held.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Earlier'}
                                        </span>

                                        <div className="flex items-center gap-1.5">
                                            <Popconfirm
                                                title="Discard Held Cart?"
                                                description={`Delete "${held.cart_reference}" permanently?`}
                                                onConfirm={() => handleDiscardHeldCart(held)}
                                                okText="Discard"
                                                cancelText="Cancel"
                                                okButtonProps={{ danger: true }}
                                            >
                                                <Button size="small" danger icon={<DeleteOutlined />} className="text-xs" />
                                            </Popconfirm>

                                            <Button
                                                size="small"
                                                type="primary"
                                                loading={recallingCartId === held.id}
                                                onClick={() => void handleRecallCart(held)}
                                                className="bg-emerald-600 hover:bg-emerald-700 border-none text-xs font-bold"
                                            >
                                                Resume Order
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Drawer>

            {/* ========================================================================= */}
            {/* MODAL 4: PRINTABLE POS THERMAL SLIP */}
            {/* ========================================================================= */}
            <Modal
                title={`${receiptTitle} / POS Slip`}
                open={isReceiptModalOpen}
                onCancel={() => {
                    setIsReceiptModalOpen(false);
                    setIsSaleSummaryOpen(true);
                }}
                footer={null}
                width={340}
                destroyOnHidden
            >
                {completedTransaction && (
                    <PosReceiptSlip
                        transaction={completedTransaction}
                        kickDrawerOnPrint={true}
                        allowDiscountToggle={true}
                        onPrinted={() => {
                            setIsReceiptModalOpen(false);
                            setIsSaleSummaryOpen(true);
                        }}
                    />
                )}
            </Modal>

            {/* ========================================================================= */}
            {/* MODAL 5: SALE SUMMARY (big tendered / change + items sold) */}
            {/* ========================================================================= */}
            <PosSaleSummaryModal
                open={isSaleSummaryOpen}
                transaction={completedTransaction}
                onClose={handleCloseSaleSummary}
            />

        </CashierLayout>
    );
}
