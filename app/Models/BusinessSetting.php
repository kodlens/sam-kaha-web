<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

/**
 * @property int $id
 * @property string $business_name
 * @property string|null $business_tagline
 * @property string|null $business_address
 * @property string|null $fda_lto_number
 * @property string|null $tin_number
 * @property string $receipt_title
 * @property string|null $receipt_footer_note
 * @property bool $show_bir_tax_breakdown
 */
class BusinessSetting extends Model
{
    public const CACHE_KEY = 'sampos.business_settings.v2';

    public const DEFAULT_NAME = 'SamPOS';

    public const DEFAULT_TAGLINE = 'Pharmacy & Convenience POS';

    public const DEFAULT_ADDRESS = 'Maranding Lala';

    public const DEFAULT_RECEIPT_TITLE = 'Sales Order';

    public const DEFAULT_RECEIPT_FOOTER_NOTE = 'This serves as your Sales Order.';

    protected $table = 'business_settings';

    protected $fillable = [
        'business_name',
        'business_tagline',
        'business_address',
        'fda_lto_number',
        'tin_number',
        'receipt_title',
        'receipt_footer_note',
        'show_bir_tax_breakdown',
    ];

    protected function casts(): array
    {
        return [
            'show_bir_tax_breakdown' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::saved(fn () => static::clearCache());
        static::deleted(fn () => static::clearCache());
    }

    public static function clearCache(): void
    {
        Cache::forget('sampos.business_settings');
        Cache::forget(self::CACHE_KEY);
    }

    /**
     * @return array{
     *     business_name: string,
     *     business_tagline: string,
     *     business_address: string,
     *     fda_lto_number: string,
     *     tin_number: string,
     *     receipt_title: string,
     *     receipt_footer_note: string,
     *     show_bir_tax_breakdown: bool
     * }
     */
    public static function defaults(): array
    {
        return [
            'business_name' => self::DEFAULT_NAME,
            'business_tagline' => self::DEFAULT_TAGLINE,
            'business_address' => self::DEFAULT_ADDRESS,
            'fda_lto_number' => '',
            'tin_number' => '',
            'receipt_title' => self::DEFAULT_RECEIPT_TITLE,
            'receipt_footer_note' => self::DEFAULT_RECEIPT_FOOTER_NOTE,
            'show_bir_tax_breakdown' => false,
        ];
    }

    /**
     * Return cached business identity array with zero per-request DB overhead.
     *
     * @return array{
     *     business_name: string,
     *     business_tagline: string,
     *     business_address: string,
     *     fda_lto_number: string,
     *     tin_number: string,
     *     receipt_title: string,
     *     receipt_footer_note: string,
     *     show_bir_tax_breakdown: bool
     * }
     */
    public static function currentData(): array
    {
        try {
            $cached = Cache::rememberForever(self::CACHE_KEY, function (): array {
                if (! Schema::hasTable('business_settings')) {
                    return self::defaults();
                }

                $record = static::query()->first();

                if (! $record) {
                    return self::defaults();
                }

                $hasReceiptFields = Schema::hasColumn('business_settings', 'receipt_title');

                return [
                    'business_name' => trim((string) $record->business_name) !== ''
                        ? trim((string) $record->business_name)
                        : self::DEFAULT_NAME,
                    'business_tagline' => $record->business_tagline ?? '',
                    'business_address' => $hasReceiptFields
                        ? ($record->business_address ?? '')
                        : self::DEFAULT_ADDRESS,
                    'fda_lto_number' => $hasReceiptFields
                        ? ($record->fda_lto_number ?? '')
                        : '',
                    'tin_number' => $hasReceiptFields
                        ? ($record->tin_number ?? '')
                        : '',
                    'receipt_title' => $hasReceiptFields && trim((string) ($record->receipt_title ?? '')) !== ''
                        ? trim((string) $record->receipt_title)
                        : self::DEFAULT_RECEIPT_TITLE,
                    'receipt_footer_note' => $hasReceiptFields
                        ? ($record->receipt_footer_note ?? '')
                        : self::DEFAULT_RECEIPT_FOOTER_NOTE,
                    'show_bir_tax_breakdown' => $hasReceiptFields
                        ? (bool) ($record->show_bir_tax_breakdown ?? false)
                        : false,
                ];
            });

            return array_merge(self::defaults(), $cached);
        } catch (\Throwable) {
            return self::defaults();
        }
    }
}
