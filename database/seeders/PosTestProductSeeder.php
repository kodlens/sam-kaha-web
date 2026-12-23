<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\ProductUnit;
use App\Models\UnitOfMeasure;
use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

/**
 * Extra in-stock products for exercising the POS with large carts.
 *
 * Safe to re-run: products are keyed by SKU (TST-*) and stock is topped back up.
 * Run alone with: php artisan db:seed --class=PosTestProductSeeder
 */
class PosTestProductSeeder extends Seeder
{
    private const MEDICINE_BATCH_QTY = 1000;

    private const SIMPLE_STOCK_QTY = 300;

    public function run(): void
    {
        $now = Carbon::now();
        $uom = UnitOfMeasure::pluck('id', 'name')->toArray();

        $piece = $uom['Piece / Tablet'] ?? 1;
        $capsule = $uom['Capsule'] ?? 2;
        $blister = $uom['Blister Pack'] ?? 3;
        $strip = $uom['Strip'] ?? 4;
        $box = $uom['Box'] ?? 5;
        $bottle = $uom['Bottle'] ?? 6;
        $sachet = $uom['Sachet'] ?? 7;
        $tube = $uom['Tube'] ?? 8;
        $bar = $uom['Bar'] ?? 9;
        $can = $uom['Can / Tin'] ?? 10;
        $pack = $uom['Pack / Roll'] ?? 11;
        $nebule = $uom['Nebule'] ?? 12;

        // [type, brand, generic, strength, form, category, classification, rx, vatable, sc_pwd, units[[uom, factor, price, cost]]]
        // The first unit listed is the base unit.
        $products = [
            // ==================== MEDICINES (FEFO / batch tracked) ====================
            ['medicine', 'Ceelin Plus', 'Ascorbic Acid + Zinc', '500mg', 'Capsule', 'Vitamins & Supplements', 'otc', false, true, true,
                [[$capsule, 1, 9.00, 5.50], [$box, 100, 850.00, 520.00]]],
            ['medicine', 'Enervon', 'Multivitamins', 'Tablet', 'Tablet', 'Vitamins & Supplements', 'otc', false, true, true,
                [[$piece, 1, 7.50, 4.80], [$blister, 10, 70.00, 46.00]]],
            ['medicine', 'Sangobion', 'Ferrous Gluconate + Multivitamins', 'Capsule', 'Capsule', 'Vitamins & Supplements', 'otc', false, true, true,
                [[$capsule, 1, 11.00, 7.00], [$strip, 10, 105.00, 68.00]]],
            ['medicine', 'Solmux', 'Carbocisteine', '500mg', 'Capsule', 'Cough & Cold', 'otc', false, true, true,
                [[$capsule, 1, 12.50, 8.00], [$strip, 10, 120.00, 78.00]]],
            ['medicine', 'Mucosolvan', 'Ambroxol Hydrochloride', '15mg / 5ml (60ml)', 'Syrup', 'Cough & Cold', 'otc', false, true, true,
                [[$bottle, 1, 185.00, 130.00]]],
            ['medicine', 'Neozep Forte', 'Phenylephrine + Chlorphenamine + Paracetamol', '10mg/2mg/500mg', 'Tablet', 'Cough & Cold', 'otc', false, true, true,
                [[$piece, 1, 6.50, 4.00], [$blister, 10, 62.00, 40.00]]],
            ['medicine', 'Imodium', 'Loperamide Hydrochloride', '2mg', 'Capsule', 'Gastrointestinal', 'otc', false, true, true,
                [[$capsule, 1, 14.00, 9.00], [$strip, 6, 80.00, 54.00]]],
            ['medicine', 'Losec', 'Omeprazole', '20mg', 'Capsule', 'Gastrointestinal', 'prescription', true, true, true,
                [[$capsule, 1, 35.00, 22.00], [$box, 14, 470.00, 300.00]]],
            ['medicine', 'Kremil-S', 'Aluminum Hydroxide + Magnesium Hydroxide + Simeticone', 'Tablet', 'Chewable Tablet', 'Gastrointestinal', 'otc', false, true, true,
                [[$piece, 1, 9.00, 5.80], [$blister, 10, 85.00, 56.00]]],
            ['medicine', 'Hydrite', 'Oral Rehydration Salts', '4.1g', 'Sachet', 'Gastrointestinal', 'otc', false, true, true,
                [[$sachet, 1, 18.00, 11.00], [$box, 25, 420.00, 270.00]]],
            ['medicine', 'Advil', 'Ibuprofen', '200mg', 'Softgel', 'Analgesic / Anti-inflammatory', 'otc', false, true, true,
                [[$capsule, 1, 10.00, 6.50], [$blister, 10, 95.00, 64.00]]],
            ['medicine', 'Claritin', 'Loratadine', '10mg', 'Tablet', 'Antihistamine', 'otc', false, true, true,
                [[$piece, 1, 30.00, 19.00], [$blister, 10, 285.00, 190.00]]],
            ['medicine', 'Keflex', 'Cefalexin', '500mg', 'Capsule', 'Antibacterial', 'prescription', true, true, true,
                [[$capsule, 1, 20.00, 12.50], [$box, 100, 1850.00, 1200.00]]],
            ['medicine', 'Ventolin', 'Salbutamol Sulfate', '2.5mg / 2.5ml', 'Nebule', 'Cough & Cold', 'prescription', true, false, true,
                [[$nebule, 1, 22.00, 14.00], [$box, 20, 420.00, 270.00]]],

            // ==================== GROCERY & PERSONAL CARE (simple stock) ====================
            ['grocery', 'Head & Shoulders Shampoo Sachet', null, '12ml', 'Sachet', 'Toiletries & Hygiene', 'general', false, true, false,
                [[$sachet, 1, 8.00, 5.50], [$pack, 12, 90.00, 62.00]]],
            ['grocery', 'Alcogel Hand Sanitizer', null, '100ml', 'Bottle', 'Toiletries & Hygiene', 'general', false, true, false,
                [[$bottle, 1, 65.00, 44.00]]],
            ['grocery', 'Dove Beauty Bar', null, '100g', 'Bar', 'Toiletries & Hygiene', 'general', false, true, false,
                [[$bar, 1, 68.00, 48.00]]],
            ['grocery', 'Oral-B Classic Toothbrush', null, 'Medium', 'Piece', 'Oral Care', 'general', false, true, false,
                [[$piece, 1, 45.00, 30.00]]],
            ['grocery', 'Listerine Cool Mint Mouthwash', null, '250ml', 'Bottle', 'Oral Care', 'general', false, true, false,
                [[$bottle, 1, 165.00, 118.00]]],
            ['grocery', 'Zesto Orange Juice Drink', null, '200ml', 'Pack', 'Beverages', 'general', false, true, false,
                [[$pack, 1, 12.00, 8.00], [$box, 10, 115.00, 78.00]]],
            ['grocery', 'Gatorade Blue Bolt', null, '500ml', 'Bottle', 'Beverages', 'general', false, true, false,
                [[$bottle, 1, 48.00, 34.00]]],
            ['grocery', 'Coke Mismo', null, '295ml', 'Bottle', 'Beverages', 'general', false, true, false,
                [[$bottle, 1, 20.00, 14.00]]],
            ['grocery', 'Johnson\'s Baby Wipes', null, '80 sheets', 'Pack', 'Baby Care', 'general', false, true, false,
                [[$pack, 1, 125.00, 88.00]]],
            ['grocery', 'Cerelac Wheat Rice', null, '120g', 'Box', 'Baby Care', 'general', false, true, false,
                [[$box, 1, 98.00, 72.00]]],
            ['grocery', 'Ensure Vanilla Powder', null, '400g', 'Can', 'Nutritional Food', 'general', false, true, false,
                [[$can, 1, 895.00, 720.00]]],

            // ==================== MEDICAL SUPPLIES (simple stock) ====================
            ['medical_supply', 'Indoplas Face Mask 3-Ply', 'Surgical Face Mask', '50 pcs', 'Box', 'Medical Supplies', 'otc', false, true, true,
                [[$piece, 1, 4.00, 2.20], [$box, 50, 180.00, 110.00]]],
            ['medical_supply', 'Terumo Disposable Syringe', 'Syringe with Needle', '3ml', 'Piece', 'Medical Supplies', 'otc', false, true, true,
                [[$piece, 1, 12.00, 7.00], [$box, 100, 1100.00, 650.00]]],
            ['medical_supply', 'Omron Digital Thermometer', 'Digital Thermometer', 'MC-246', 'Piece', 'Medical Supplies', 'otc', false, true, true,
                [[$piece, 1, 285.00, 190.00]]],
            ['medical_supply', 'Johnson\'s Cotton Balls', 'Cotton Balls', '100 pcs', 'Pack', 'First Aid & Wound Care', 'otc', false, true, true,
                [[$pack, 1, 75.00, 50.00]]],
            ['medical_supply', 'Band-Aid Plastic Strips', 'Adhesive Bandage', '10 strips', 'Box', 'First Aid & Wound Care', 'otc', false, true, true,
                [[$box, 1, 55.00, 36.00]]],
            ['medical_supply', 'Betadine Antiseptic Solution', 'Povidone-Iodine', '10% (60ml)', 'Bottle', 'First Aid & Wound Care', 'otc', false, true, true,
                [[$bottle, 1, 210.00, 150.00]]],
            ['medical_supply', 'Elastic Bandage', 'Elastic Bandage', '3 inches', 'Roll', 'First Aid & Wound Care', 'otc', false, true, true,
                [[$pack, 1, 65.00, 42.00]]],
        ];

        foreach ($products as $i => $row) {
            [$type, $brand, $generic, $strength, $form, $categoryName, $classification, $rx, $vatable, $scPwd, $units] = $row;

            $seq = $i + 1;
            $isMedicine = $type === 'medicine';

            $category = Category::firstOrCreate(
                ['name' => $categoryName],
                [
                    'slug' => Str::slug($categoryName),
                    'department' => $type,
                    'color' => $isMedicine ? 'emerald' : ($type === 'grocery' ? 'blue' : 'purple'),
                    'is_active' => true,
                ]
            );

            $product = Product::updateOrCreate(
                ['sku' => sprintf('TST-%03d', $seq)],
                [
                    'product_type' => $type,
                    'brand_name' => $brand,
                    'generic_name' => $generic,
                    'dosage_strength' => $strength,
                    'dosage_form' => $form,
                    'category' => $categoryName,
                    'category_id' => $category->id,
                    'barcode' => sprintf('2000000%06d', $seq),
                    'classification' => $classification,
                    'requires_prescription' => $rx,
                    'is_vatable' => $vatable,
                    'sc_pwd_discountable' => $scPwd,
                    'reorder_level' => 20,
                    'track_batch_expiry' => $isMedicine,
                    'stock_quantity' => $isMedicine ? 0 : self::SIMPLE_STOCK_QTY,
                    'description' => 'POS test product',
                    'is_active' => true,
                ]
            );

            foreach ($units as $u => [$uomId, $factor, $price, $cost]) {
                ProductUnit::updateOrCreate(
                    ['product_id' => $product->id, 'unit_of_measure_id' => $uomId],
                    [
                        'conversion_factor' => $factor,
                        'price' => $price,
                        'cost' => $cost,
                        'is_base_unit' => $u === 0,
                    ]
                );
            }

            if ($isMedicine) {
                ProductBatch::updateOrCreate(
                    ['product_id' => $product->id, 'batch_number' => sprintf('LOT-TST-%03d', $seq)],
                    [
                        'expiry_date' => $now->copy()->addMonths(18)->format('Y-m-d'),
                        'manufacturing_date' => $now->copy()->subMonths(2)->format('Y-m-d'),
                        'received_date' => $now->copy()->subDays(7)->format('Y-m-d'),
                        'quantity_received' => self::MEDICINE_BATCH_QTY,
                        'quantity_remaining' => self::MEDICINE_BATCH_QTY,
                        'unit_cost' => $units[0][3],
                        'supplier_name' => 'POS Test Supplier',
                        'supplier_invoice_no' => sprintf('INV-TST-%03d', $seq),
                        'status' => 'active',
                        'notes' => 'POS test stock.',
                    ]
                );
            }
        }
    }
}
