import type { ThemeConfig } from 'antd';

export const sampickleTheme: ThemeConfig = {
    token: {
        colorPrimary: '#10B981',
        colorPrimaryHover: '#059669',
        colorPrimaryActive: '#047857',
        colorSuccess: '#10B981',
        colorWarning: '#F59E0B',
        colorError: '#EF4444',
        colorTextBase: '#0F172A',
        colorBgContainer: '#FFFFFF',
        colorBorder: '#E2E8F0',
        colorBorderSecondary: '#F1F5F9',
        borderRadius: 10,
        fontFamily: "'Instrument Sans', ui-sans-serif, system-ui, sans-serif",
    },

    components: {
        Button: {
            colorPrimary: '#059669',
            colorPrimaryHover: '#10B981',
            colorPrimaryActive: '#047857',
            primaryColor: '#FFFFFF',
            primaryShadow: 'none',

            controlHeight: 38,
            controlHeightSM: 30,
            controlHeightLG: 44,
            borderRadius: 9,
            fontWeight: 600,
            paddingInline: 16,
            paddingInlineSM: 12,
            paddingInlineLG: 22,

            defaultBg: '#FFFFFF',
            defaultColor: '#334155',
            defaultBorderColor: '#E2E8F0',
            defaultShadow: 'none',

            defaultHoverBg: '#ECFDF5',
            defaultHoverColor: '#047857',
            defaultHoverBorderColor: '#6EE7B7',

            textHoverBg: '#F1F5F9',
        },

        Select: {
            optionActiveBg: '#F0FDF4',
            optionSelectedBg: '#ECFDF5',
            optionSelectedColor: '#065F46',
            optionSelectedFontWeight: 600,
            activeBorderColor: '#10B981',
            activeOutlineColor: 'rgba(16, 185, 129, 0.14)',
            hoverBorderColor: '#34D399',
        },

        Input: {
            activeBorderColor: '#10B981',
            hoverBorderColor: '#34D399',
            activeShadow: '0 0 0 2px rgba(16, 185, 129, 0.12)',
        },

        Table: {
            headerBg: '#F8FAFC',
            headerColor: '#475569',
            borderColor: '#F1F5F9',
            rowHoverBg: '#F8FAFC',
        },

        Card: {
            colorBorderSecondary: '#E2E8F0',
        },
    },
};
