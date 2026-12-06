import { StyleProvider } from '@ant-design/cssinjs';
import { createInertiaApp, router } from '@inertiajs/react';
import { App as AntApp, ConfigProvider } from 'antd';
import { AdminShell } from '@/layouts/admin-layout';
import { DEFAULT_BUSINESS_NAME } from '@/hooks/use-business-settings';
import { sampickleTheme } from './theme/sampickle-theme';
import { initializeTheme } from '@/hooks/use-appearance';

let activeBusinessName: string = DEFAULT_BUSINESS_NAME;
let latestPageTitle: string = '';

const extractBusinessName = (pageObj: unknown): string => {
    const maybeName = (
        pageObj as { props?: { business?: { business_name?: string } } }
    )?.props?.business?.business_name;
    return maybeName && maybeName.trim() !== ''
        ? maybeName.trim()
        : DEFAULT_BUSINESS_NAME;
};

const syncCsrfMetaTag = (pageObj: unknown): void => {
    if (typeof document === 'undefined') return;
    const token = (pageObj as { props?: { csrf_token?: string } })?.props
        ?.csrf_token;
    if (!token || typeof token !== 'string') return;

    let meta = document.querySelector(
        'meta[name="csrf-token"]',
    ) as HTMLMetaElement | null;
    if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'csrf-token';
        document.head.appendChild(meta);
    }
    meta.content = token;
};

router.on('navigate', (event) => {
    syncCsrfMetaTag(event.detail.page);

    const nextName = extractBusinessName(event.detail.page);
    if (nextName !== activeBusinessName) {
        activeBusinessName = nextName;
        if (typeof document !== 'undefined') {
            document.title = latestPageTitle
                ? `${latestPageTitle} — ${activeBusinessName}`
                : activeBusinessName;
        }
    }
});

router.on('success', (event) => {
    syncCsrfMetaTag(event.detail.page);
});

// Set light / dark mode on load
initializeTheme();

void createInertiaApp({
    title: (title) => {
        latestPageTitle = title || '';
        return title ? `${title} — ${activeBusinessName}` : activeBusinessName;
    },
    strictMode: true,
    layout: (name) => (name.startsWith('admin/') ? AdminShell : null),
    withApp(app, { page }) {
        activeBusinessName = extractBusinessName(page);
        syncCsrfMetaTag(page);

        return (
            <StyleProvider layer>
                <ConfigProvider theme={sampickleTheme}>
                    <AntApp>{app}</AntApp>
                </ConfigProvider>
            </StyleProvider>
        );
    },
    progress: {
        color: '#10B981',
    },
});
