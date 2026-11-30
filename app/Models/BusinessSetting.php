<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

/**
 * @property int $id
 * @property string $business_name
 * @property string|null $business_tagline
 */
class BusinessSetting extends Model
{
    public const CACHE_KEY = 'sampos.business_settings';

    public const DEFAULT_NAME = 'SamPOS';

    public const DEFAULT_TAGLINE = 'Pharmacy & Convenience POS';

    protected $table = 'business_settings';

    protected $fillable = [
        'business_name',
        'business_tagline',
    ];

    protected static function booted(): void
    {
        static::saved(fn () => static::clearCache());
        static::deleted(fn () => static::clearCache());
    }

    public static function clearCache(): void
    {
        Cache::forget(self::CACHE_KEY);
    }

    /**
     * Return cached business identity array with zero per-request DB overhead.
     *
     * @return array{business_name: string, business_tagline: string}
     */
    public static function currentData(): array
    {
        try {
            return Cache::rememberForever(self::CACHE_KEY, function (): array {
                if (! Schema::hasTable('business_settings')) {
                    return [
                        'business_name' => self::DEFAULT_NAME,
                        'business_tagline' => self::DEFAULT_TAGLINE,
                    ];
                }

                $record = static::query()->first();

                if (! $record) {
                    return [
                        'business_name' => self::DEFAULT_NAME,
                        'business_tagline' => self::DEFAULT_TAGLINE,
                    ];
                }

                return [
                    'business_name' => trim($record->business_name) !== ''
                        ? $record->business_name
                        : self::DEFAULT_NAME,
                    'business_tagline' => $record->business_tagline ?? '',
                ];
            });
        } catch (\Throwable) {
            return [
                'business_name' => self::DEFAULT_NAME,
                'business_tagline' => self::DEFAULT_TAGLINE,
            ];
        }
    }
}
