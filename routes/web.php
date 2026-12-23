<?php

use App\Http\Controllers\AccountPasswordController;
use App\Http\Controllers\AccountProfileController;
use App\Http\Controllers\Admin\BatchController;
use App\Http\Controllers\Admin\BusinessSettingController;
use App\Http\Controllers\Admin\CategoryController;
use App\Http\Controllers\Admin\LocationController;
use App\Http\Controllers\Admin\DashboardController as AdminDashboardController;
use App\Http\Controllers\Admin\DiscountController;
use App\Http\Controllers\Admin\InventoryAdjustmentController;
use App\Http\Controllers\Admin\InventoryReportController;
use App\Http\Controllers\Admin\ProductController;
use App\Http\Controllers\Admin\ReportController;
use App\Http\Controllers\Admin\ShiftAuditController;
use App\Http\Controllers\Admin\StaffController;
use App\Http\Controllers\Admin\UnitOfMeasureController;
use App\Http\Controllers\Cashier\PosController;
use App\Http\Controllers\Cashier\ShiftController;
use App\Http\Controllers\QzSecurityController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::inertia('/', 'welcome')->name('home');

Route::middleware(['auth', 'verified'])->group(function () {
    // Role-based destination redirect
    Route::get('/dashboard', function (Request $request) {
        $user = $request->user();

        if ($user->isAdmin()) {
            return redirect()->route('admin.dashboard');
        }

        return redirect()->route('cashier.pos');
    })->name('dashboard');

    // QZ Tray certificate & SHA-512 request signing (Cashier & Admin)
    Route::get('/qz/certificate', [QzSecurityController::class, 'certificate'])->name('qz.certificate');
    Route::get('/qz/certificate/download', [QzSecurityController::class, 'downloadCertificate'])->name('qz.certificate.download');
    Route::post('/qz/sign', [QzSecurityController::class, 'sign'])->name('qz.sign');

    // Self-service password change (Cashier & Admin)
    Route::put('/account/password', [AccountPasswordController::class, 'update'])
        ->middleware('throttle:10,1')
        ->name('account.password.update');

    // Self-service profile (name, sex, phone). Username/email is admin-only.
    Route::put('/account/profile', [AccountProfileController::class, 'update'])
        ->middleware('throttle:10,1')
        ->name('account.profile.update');

    // Admin module routes (Admin accounts only)
    Route::prefix('admin')->name('admin.')->middleware('role:admin')->group(function () {
        Route::get('/dashboard', [AdminDashboardController::class, 'index'])->name('dashboard');

        // Module 2: Unit of Measure (UOM)
        Route::get('/uom', [UnitOfMeasureController::class, 'index'])->name('uom.index');
        Route::post('/uom', [UnitOfMeasureController::class, 'store'])->name('uom.store');
        Route::put('/uom/{uom}', [UnitOfMeasureController::class, 'update'])->name('uom.update');
        Route::patch('/uom/{uom}/toggle', [UnitOfMeasureController::class, 'toggleStatus'])->name('uom.toggle');
        Route::delete('/uom/{uom}', [UnitOfMeasureController::class, 'destroy'])->name('uom.destroy');

        // Module 2B: Product Category Management
        Route::get('/categories', [CategoryController::class, 'index'])->name('categories.index');
        Route::post('/categories', [CategoryController::class, 'store'])->name('categories.store');
        Route::put('/categories/{category}', [CategoryController::class, 'update'])->name('categories.update');
        Route::patch('/categories/{category}/toggle', [CategoryController::class, 'toggleStatus'])->name('categories.toggle');
        Route::delete('/categories/{category}', [CategoryController::class, 'destroy'])->name('categories.destroy');

        // Module 2C: Shelf / Storage Locations
        Route::get('/locations', [LocationController::class, 'index'])->name('locations.index');
        Route::post('/locations', [LocationController::class, 'store'])->name('locations.store');
        Route::put('/locations/{location}', [LocationController::class, 'update'])->name('locations.update');
        Route::patch('/locations/{location}/toggle', [LocationController::class, 'toggleStatus'])->name('locations.toggle');
        Route::delete('/locations/{location}', [LocationController::class, 'destroy'])->name('locations.destroy');

        // Module 3: Product Masterlist
        Route::get('/products', [ProductController::class, 'index'])->name('products.index');
        Route::get('/products/list', [ProductController::class, 'list'])->name('products.list');
        Route::post('/products', [ProductController::class, 'store'])->name('products.store');
        Route::post('/products/{product}/stock-update', [ProductController::class, 'quickUpdateStock'])->name('products.stock-update');
        Route::put('/products/{product}', [ProductController::class, 'update'])->name('products.update');
        Route::patch('/products/{product}/toggle', [ProductController::class, 'toggleStatus'])->name('products.toggle');
        Route::delete('/products/{product}', [ProductController::class, 'destroy'])->name('products.destroy');

        // Module 4: Batches & Expiry (FEFO)
        Route::get('/batches', [BatchController::class, 'index'])->name('batches.index');
        Route::post('/batches', [BatchController::class, 'store'])->name('batches.store');
        Route::put('/batches/{batch}', [BatchController::class, 'update'])->name('batches.update');
        Route::patch('/batches/{batch}/quarantine', [BatchController::class, 'quarantine'])->name('batches.quarantine');
        Route::post('/batches/{batch}/adjust', [BatchController::class, 'adjustStock'])->name('batches.adjust');
        Route::get('/products/{product}/batches', [BatchController::class, 'productBatches'])->name('products.batches');

        // Module 4B: Grocery Stock In/Out & Unified Stock Movement Ledger (Stock Card)
        Route::get('/inventory-adjustments', [InventoryAdjustmentController::class, 'index'])->name('inventory-adjustments.index');
        Route::post('/inventory-adjustments', [InventoryAdjustmentController::class, 'store'])->name('inventory-adjustments.store');

        // Module 5: Discounts & Philippine Statutory Benefits
        Route::get('/discounts', [DiscountController::class, 'index'])->name('discounts.index');
        Route::post('/discounts', [DiscountController::class, 'store'])->name('discounts.store');
        Route::put('/discounts/{discount}', [DiscountController::class, 'update'])->name('discounts.update');
        Route::patch('/discounts/{discount}/toggle', [DiscountController::class, 'toggleStatus'])->name('discounts.toggle');

        // Module 6: Cashier Shifts & Cash Drawer Audit
        Route::get('/shifts', [ShiftAuditController::class, 'index'])->name('shifts.index');
        Route::post('/shifts/{shift}/force-close', [ShiftAuditController::class, 'forceClose'])->name('shifts.force-close');

        // Module 8: Printable BIR & Management Reports
        Route::get('/reports', [ReportController::class, 'index'])->name('reports.index');
        Route::get('/reports/sales/pdf', [ReportController::class, 'exportSalesPdf'])->name('reports.sales.pdf');

        // Module 8B: Dedicated Inventory Valuation, Reorder & Expiry Reports
        Route::get('/inventory-reports', [InventoryReportController::class, 'index'])->name('inventory-reports.index');
        Route::get('/inventory-reports/pdf', [InventoryReportController::class, 'exportPdf'])->name('inventory-reports.pdf');

        // Module 9: Business & Website Settings
        Route::get('/settings', [BusinessSettingController::class, 'edit'])->name('settings.edit');
        Route::put('/settings', [BusinessSettingController::class, 'update'])->name('settings.update');

        // Module 10: Staff & Cashiers (Users Management)
        Route::get('/staff', [StaffController::class, 'index'])->name('staff.index');
        Route::post('/staff', [StaffController::class, 'store'])->name('staff.store');
        Route::put('/staff/{staff}', [StaffController::class, 'update'])->name('staff.update');
        Route::put('/staff/{staff}/password', [StaffController::class, 'resetPassword'])->name('staff.reset-password');
        Route::patch('/staff/{staff}/toggle', [StaffController::class, 'toggleStatus'])->name('staff.toggle');
        Route::delete('/staff/{staff}', [StaffController::class, 'destroy'])->name('staff.destroy');
    });

    // Cashier module routes (Cashier accounts only)
    Route::prefix('cashier')->name('cashier.')->middleware('role:cashier')->group(function () {
        Route::get('/pos', [PosController::class, 'index'])->name('pos');
        Route::get('/pos/products', [PosController::class, 'searchProducts'])->name('pos.products');
        Route::get('/pos/transactions', [PosController::class, 'transactionHistory'])->name('pos.transactions');
        Route::get('/pos/sales-report', [PosController::class, 'salesReport'])->name('pos.sales-report');
        Route::post('/pos/checkout', [PosController::class, 'checkout'])->name('pos.checkout');
        Route::post('/pos/hold-cart', [PosController::class, 'holdCart'])->name('pos.hold-cart');
        Route::post('/pos/held-cart/{heldCart}/recall', [PosController::class, 'recallHeldCart'])->name('pos.recall-held-cart');
        Route::delete('/pos/held-cart/{heldCart}', [PosController::class, 'deleteHeldCart'])->name('pos.delete-held-cart');

        // Shift management
        Route::post('/shifts/open', [ShiftController::class, 'store'])->name('shifts.open');
        Route::post('/shifts/{shift}/drop', [ShiftController::class, 'cashDrop'])->name('shifts.drop');
        Route::post('/shifts/{shift}/close', [ShiftController::class, 'close'])->name('shifts.close');
        Route::get('/shifts/{shift}/reading', [ShiftController::class, 'reading'])->name('shifts.reading');
    });
});

require __DIR__.'/auth.php';
require __DIR__.'/settings.php';
