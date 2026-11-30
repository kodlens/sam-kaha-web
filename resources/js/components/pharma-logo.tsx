import React from 'react';
import { MedicineBoxOutlined } from '@ant-design/icons';
import { useBusinessSettings } from '@/hooks/use-business-settings';

interface PharmaLogoProps {
    className?: string;
    variant?: 'dark' | 'light';
    collapsed?: boolean;
    overrideName?: string;
    overrideTagline?: string;
}

export default function PharmaLogo({
    className = '',
    variant = 'dark',
    collapsed = false,
    overrideName,
    overrideTagline,
}: PharmaLogoProps) {
    const { businessName, businessTagline } = useBusinessSettings();
    const isLightText = variant === 'light';

    const displayName =
        overrideName !== undefined
            ? overrideName.trim() || 'SamPOS'
            : businessName;
    const displayTagline =
        overrideTagline !== undefined ? overrideTagline.trim() : businessTagline;

    return (
        <div className={`inline-flex items-center gap-2.5 select-none min-w-0 ${className}`}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-xs">
                <MedicineBoxOutlined className="text-lg" />
            </div>

            {!collapsed && (
                <div className="flex flex-col leading-none min-w-0">
                    <span
                        className={`truncate max-w-[165px] text-[15px] font-extrabold tracking-tight ${
                            isLightText ? 'text-white' : 'text-slate-900'
                        }`}
                    >
                        {displayName}
                    </span>
                    {displayTagline && (
                        <span
                            className={`truncate max-w-[165px] mt-0.5 text-[10px] font-medium tracking-wide uppercase ${
                                isLightText ? 'text-emerald-300' : 'text-slate-400'
                            }`}
                        >
                            {displayTagline}
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}
