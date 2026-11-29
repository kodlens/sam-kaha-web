<?php

use App\Models\CashierShift;
use App\Models\DiscountType;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\ProductUnit;
use App\Models\Transaction;
use App\Models\TransactionItem;
use App\Models\UnitOfMeasure;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function () {
    $db = config('database.connections.'.config('database.default').'.database');
    if ($db !== ':memory:' && ! str_ends_with((string) $db, '_test')) {
        $this->fail("Refusing to run destructive tests against database '{$db}'.");
    }

    $this->admin = User::factory()->create(['name' => 'Admin Owner', 'role' => 'admin', 'status' => 'active']);
    $this->cashierA = User::factory()->create(['name' => 'Cashier Anna', 'role' => 'cashier', 'status' => 'active']);
    $this->cashierB = User::factory()->create(['name' => 'Cashier Ben', 'role' => 'cashier', 'status' => 'active']);

    $this->shiftA = CashierShift::create([
        'cashier_id' => $this->cashierA->id,
        'opening_float' => 1000,
        'expected_cash' => 1000,
        'status' => 'open',
        'opened_at' => now(),
    ]);

    $this->shiftB = CashierShift::create([
        'cashier_id' => $this->cashierB->id,
        'opening_float' => 1000,
        'expected_cash' => 1000,
        'status' => 'open',
        'opened_at' => now(),
    ]);

    $this->piece = UnitOfMeasure::create(['name' => 'Piece / Tablet', 'short_code' => 'pc', 'is_active' => true]);

    $this->medicine = Product::create([
        'product_type' => 'medicine',
        'brand_name' => 'Biogesic',
        'generic_name' => 'Paracetamol',
        'dosage_strength' => '500mg',
        'dosage_form' => 'Tablet',
        'sku' => 'BIO-500',
        'classification' => 'otc',
        'is_vatable' => true,
        'sc_pwd_discountable' => true,
        'track_batch_expiry' => true,
        'stock_quantity' => 0,
        'is_active' => true,
    ]);

    ProductUnit::create([
        'product_id' => $this->medicine->id,
        'unit_of_measure_id' => $this->piece->id,
        'conversion_factor' => 1,
        'price' => 11.20,
        'cost' => 6.00,
        'is_base_unit' => true,
    ]);

    $this->batch = ProductBatch::create([
        'product_id' => $this->medicine->id,
        'batch_number' => 'BATCH-001',
        'expiry_date' => now()->addYear()->toDateString(),
        'quantity_received' => 200,
        'quantity_remaining' => 200,
        'unit_cost' => 6.00,
        'status' => 'active',
    ]);

    $this->grocery = Product::create([
        'product_type' => 'grocery',
        'brand_name' => 'Bottled Water 500ml',
        'sku' => 'WAT-500',
        'classification' => 'general',
        'is_vatable' => true,
        'sc_pwd_discountable' => false,
        'track_batch_expiry' => false,
        'stock_quantity' => 100,
        'is_active' => true,
    ]);

    ProductUnit::create([
        'product_id' => $this->grocery->id,
        'unit_of_measure_id' => $this->piece->id,
        'conversion_factor' => 1,
        'price' => 22.40,
        'cost' => 12.00,
        'is_base_unit' => true,
    ]);

    $this->seniorDiscount = DiscountType::create([
        'name' => 'Senior Citizen (20%)',
        'code' => 'SC',
        'percentage' => 20,
        'is_vat_exempt' => true,
        'requires_id' => true,
        'requires_booklet' => false,
        'applies_to' => 'medicines_and_supplies',
        'is_statutory' => true,
        'is_active' => true,
    ]);
});

it('aggregates daily sales, BIR VAT breakdown, statutory discounts, COGS, and departments accurately', function () {
    // Tx 1: Senior Citizen cash purchase of 10 tablets @ 11.20 = 112.00 gross
    // VAT-exempt base = 100.00, VAT relief = 12.00, 20% SC discount = 20.00, Net = 80.00, COGS = 60.00
    $tx1 = Transaction::create([
        'invoice_number' => 'INV-20261130-0001',
        'cashier_shift_id' => $this->shiftA->id,
        'cashier_id' => $this->cashierA->id,
        'subtotal' => 112.00,
        'vatable_sales' => 0.00,
        'vat_exempt_sales' => 100.00,
        'vat_amount' => 0.00,
        'vat_relief_amount' => 12.00,
        'discount_amount' => 20.00,
        'discount_type_id' => $this->seniorDiscount->id,
        'customer_name' => 'Lola Rosa',
        'customer_id_number' => 'OSCA-12345',
        'total_amount' => 80.00,
        'paid_amount' => 100.00,
        'change_amount' => 20.00,
        'payment_method' => 'cash',
        'status' => 'completed',
    ]);

    TransactionItem::create([
        'transaction_id' => $tx1->id,
        'product_id' => $this->medicine->id,
        'product_batch_id' => $this->batch->id,
        'unit_of_measure_id' => $this->piece->id,
        'conversion_factor' => 1,
        'quantity' => 10,
        'quantity_in_base_units' => 10,
        'unit_price' => 11.20,
        'subtotal' => 112.00,
        'discount_amount' => 0.00,
        'total_amount' => 112.00,
        'is_vatable' => true,
        'sc_pwd_discountable' => true,
    ]);

    // Tx 2: Regular GCash purchase of 5 grocery waters @ 22.40 = 112.00 gross
    // VATable = 100.00, 12% VAT = 12.00, Net = 112.00, COGS = 60.00
    $tx2 = Transaction::create([
        'invoice_number' => 'INV-20261130-0002',
        'cashier_shift_id' => $this->shiftB->id,
        'cashier_id' => $this->cashierB->id,
        'subtotal' => 112.00,
        'vatable_sales' => 100.00,
        'vat_exempt_sales' => 0.00,
        'vat_amount' => 12.00,
        'vat_relief_amount' => 0.00,
        'discount_amount' => 0.00,
        'total_amount' => 112.00,
        'paid_amount' => 112.00,
        'change_amount' => 0.00,
        'payment_method' => 'gcash',
        'status' => 'completed',
    ]);

    TransactionItem::create([
        'transaction_id' => $tx2->id,
        'product_id' => $this->grocery->id,
        'product_batch_id' => null,
        'unit_of_measure_id' => $this->piece->id,
        'conversion_factor' => 1,
        'quantity' => 5,
        'quantity_in_base_units' => 5,
        'unit_price' => 22.40,
        'subtotal' => 112.00,
        'discount_amount' => 0.00,
        'total_amount' => 112.00,
        'is_vatable' => true,
        'sc_pwd_discountable' => false,
    ]);

    // Tx 3: Cancelled transaction (must NOT inflate net sales)
    Transaction::create([
        'invoice_number' => 'INV-20261130-0003',
        'cashier_shift_id' => $this->shiftA->id,
        'cashier_id' => $this->cashierA->id,
        'subtotal' => 500.00,
        'vatable_sales' => 446.43,
        'vat_exempt_sales' => 0.00,
        'vat_amount' => 53.57,
        'vat_relief_amount' => 0.00,
        'discount_amount' => 0.00,
        'total_amount' => 500.00,
        'paid_amount' => 500.00,
        'change_amount' => 0.00,
        'payment_method' => 'cash',
        'status' => 'cancelled',
    ]);

    $today = now()->toDateString();

    $this->actingAs($this->admin)
        ->get("/admin/reports?date_from={$today}&date_to={$today}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('admin/reports/index')
            ->where('summary.tx_count', 2)
            ->where('summary.cancelled_count', 1)
            ->where('summary.cancelled_amount', 500)
            ->where('summary.items_dispensed', 15)
            ->where('summary.first_invoice', 'INV-20261130-0001')
            ->where('summary.last_invoice', 'INV-20261130-0002')
            ->where('summary.gross_sales', 224)
            ->where('summary.vatable_sales', 100)
            ->where('summary.vat_exempt_sales', 100)
            ->where('summary.vat_amount', 12)
            ->where('summary.vat_relief_amount', 12)
            ->where('summary.statutory_discount_amount', 20)
            ->where('summary.net_sales', 192)
            ->where('summary.net_revenue_ex_vat', 180)
            ->where('summary.estimated_cogs', 120)
            ->where('summary.gross_profit', 60)
            ->has('dailyBreakdown', 1)
            ->has('topProducts', 2)
            ->has('transactions', 3)
        );
});

it('filters the sales report by cashier, payment method, and date range', function () {
    $yesterdayTx = Transaction::create([
        'invoice_number' => 'INV-YESTERDAY-0001',
        'cashier_shift_id' => $this->shiftA->id,
        'cashier_id' => $this->cashierA->id,
        'subtotal' => 56.00,
        'vatable_sales' => 50.00,
        'vat_exempt_sales' => 0.00,
        'vat_amount' => 6.00,
        'vat_relief_amount' => 0.00,
        'discount_amount' => 0.00,
        'total_amount' => 56.00,
        'paid_amount' => 60.00,
        'change_amount' => 4.00,
        'payment_method' => 'cash',
        'status' => 'completed',
    ]);
    $yesterdayTx->forceFill([
        'created_at' => now()->subDay()->setTime(14, 0),
        'updated_at' => now()->subDay()->setTime(14, 0),
    ])->saveQuietly();

    Transaction::create([
        'invoice_number' => 'INV-TODAY-GCASH',
        'cashier_shift_id' => $this->shiftB->id,
        'cashier_id' => $this->cashierB->id,
        'subtotal' => 112.00,
        'vatable_sales' => 100.00,
        'vat_exempt_sales' => 0.00,
        'vat_amount' => 12.00,
        'vat_relief_amount' => 0.00,
        'discount_amount' => 0.00,
        'total_amount' => 112.00,
        'paid_amount' => 112.00,
        'change_amount' => 0.00,
        'payment_method' => 'gcash',
        'status' => 'completed',
    ]);

    $today = now()->toDateString();

    $this->actingAs($this->admin)
        ->get("/admin/reports?date_from={$today}&date_to={$today}&cashier_id={$this->cashierB->id}&payment_method=gcash")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('summary.tx_count', 1)
            ->where('summary.net_sales', 112)
            ->where('summary.first_invoice', 'INV-TODAY-GCASH')
        );
});

it('generates a valid A4 PDF document for printing and downloading', function () {
    Transaction::create([
        'invoice_number' => 'INV-PDF-0001',
        'cashier_shift_id' => $this->shiftA->id,
        'cashier_id' => $this->cashierA->id,
        'subtotal' => 112.00,
        'vatable_sales' => 100.00,
        'vat_exempt_sales' => 0.00,
        'vat_amount' => 12.00,
        'vat_relief_amount' => 0.00,
        'discount_amount' => 0.00,
        'total_amount' => 112.00,
        'paid_amount' => 120.00,
        'change_amount' => 8.00,
        'payment_method' => 'cash',
        'status' => 'completed',
    ]);

    $today = now()->toDateString();

    $inlineResponse = $this->actingAs($this->admin)
        ->get("/admin/reports/sales/pdf?date_from={$today}&date_to={$today}&include_invoices=1&download=0");

    $inlineResponse->assertOk();
    expect($inlineResponse->headers->get('content-type'))->toContain('application/pdf');
    expect($inlineResponse->headers->get('content-disposition'))->toContain('inline');
    expect(substr($inlineResponse->getContent(), 0, 4))->toBe('%PDF');

    $downloadResponse = $this->actingAs($this->admin)
        ->get("/admin/reports/sales/pdf?date_from={$today}&date_to={$today}&include_invoices=0&download=1");

    $downloadResponse->assertOk();
    expect($downloadResponse->headers->get('content-disposition'))->toContain('attachment');
    expect(substr($downloadResponse->getContent(), 0, 4))->toBe('%PDF');
});
