import React from 'react';
import { MedicineBoxOutlined } from '@ant-design/icons';

interface PharmaLogoProps {
    className?: string;
    variant?: 'dark' | 'light';
    collapsed?: boolean;
}

export default function PharmaLogo({
    className = '',
    variant = 'dark',
    collapsed = false,
}: PharmaLogoProps) {
    const isLightText = variant === 'light';

    return (
        <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-xs">
                <MedicineBoxOutlined className="text-lg" />
            </div>

            {!collapsed && (
                <div className="flex flex-col leading-none">
                    <span
                        className={`text-[15px] font-extrabold tracking-tight ${
                            isLightText ? 'text-white' : 'text-slate-900'
                        }`}
                    >
                        SAM<span className="text-emerald-600">PHARMA</span>
                    </span>
                    <span
                        className={`mt-0.5 text-[10px] font-medium tracking-wide uppercase ${
                            isLightText ? 'text-emerald-300' : 'text-slate-400'
                        }`}
                    >
                        Pharmacy & POS
                    </span>
                </div>
            )}
        </div>
    );
}
