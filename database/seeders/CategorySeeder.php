<?php

namespace Database\Seeders;

use App\Models\Category;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class CategorySeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $categories = [
            // Medicine Categories
            ['name' => 'Analgesic / Antipyretic', 'department' => 'medicine', 'color' => 'emerald', 'description' => 'Pain relievers and fever reducers (e.g. Paracetamol).'],
            ['name' => 'Analgesic / Anti-inflammatory', 'department' => 'medicine', 'color' => 'teal', 'description' => 'NSAIDs for pain, toothache, and inflammation (e.g. Mefenamic Acid, Ibuprofen).'],
            ['name' => 'Antibacterial', 'department' => 'medicine', 'color' => 'amber', 'description' => 'Prescription antibiotics for bacterial infections.'],
            ['name' => 'Antihistamine', 'department' => 'medicine', 'color' => 'cyan', 'description' => 'Allergy, rhinitis, and itch relief medications.'],
            ['name' => 'Antihypertensive', 'department' => 'medicine', 'color' => 'rose', 'description' => 'Blood pressure and cardiovascular maintenance medicines.'],
            ['name' => 'Antidiabetic', 'department' => 'medicine', 'color' => 'indigo', 'description' => 'Blood glucose control and diabetes maintenance medications.'],
            ['name' => 'Pediatric Antipyretic', 'department' => 'medicine', 'color' => 'green', 'description' => 'Infant and children fever/pain drops and syrups.'],
            ['name' => 'Vitamins & Supplements', 'department' => 'medicine', 'color' => 'gold', 'description' => 'Multivitamins, Vitamin C, Zinc, and daily health supplements.'],
            ['name' => 'Cough & Cold', 'department' => 'medicine', 'color' => 'sky', 'description' => 'Mucolytics, decongestants, and cough remedies.'],
            ['name' => 'Gastrointestinal', 'department' => 'medicine', 'color' => 'lime', 'description' => 'Antacids, anti-diarrheals, and digestive relief.'],

            // Grocery & Personal Care Categories
            ['name' => 'Toiletries & Hygiene', 'department' => 'grocery', 'color' => 'blue', 'description' => 'Bath soaps, shampoos, sanitizers, and hygiene essentials.'],
            ['name' => 'Oral Care', 'department' => 'grocery', 'color' => 'cyan', 'description' => 'Toothpaste, toothbrushes, and mouthwash.'],
            ['name' => 'Beverages', 'department' => 'grocery', 'color' => 'sky', 'description' => 'Bottled water, electrolyte drinks, and ready-to-drink beverages.'],
            ['name' => 'Baby Care', 'department' => 'grocery', 'color' => 'pink', 'description' => 'Diapers, baby wipes, milk formula, and infant care.'],
            ['name' => 'Nutritional Food', 'department' => 'grocery', 'color' => 'orange', 'description' => 'Adult nutritional milk, cereal drinks, and snacks.'],

            // Medical Supplies Categories
            ['name' => 'Medical Supplies', 'department' => 'medical_supply', 'color' => 'purple', 'description' => 'Alcohol, face masks, syringes, gauze, and diagnostic consumables.'],
            ['name' => 'First Aid & Wound Care', 'department' => 'medical_supply', 'color' => 'magenta', 'description' => 'Bandages, antiseptics, cotton, and wound dressings.'],
        ];

        foreach ($categories as $index => $item) {
            Category::updateOrCreate(
                ['name' => $item['name']],
                [
                    'slug' => Str::slug($item['name']),
                    'department' => $item['department'],
                    'color' => $item['color'],
                    'description' => $item['description'],
                    'sort_order' => $index + 1,
                    'is_active' => true,
                ]
            );
        }
    }
}
