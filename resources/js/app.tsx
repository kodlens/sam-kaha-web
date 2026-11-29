import { createInertiaApp } from '@inertiajs/react';
import { App as AntApp, ConfigProvider } from 'antd';
import { AdminShell } from '@/layouts/admin-layout';
import { sampickleTheme } from './theme/sampickle-theme';
import { initializeTheme } from '@/hooks/use-appearance';

const appName = import.meta.env.VITE_APP_NAME || 'SAM PHARMA POS';

// Set light / dark mode on load
initializeTheme();

void createInertiaApp({
    title: (title) => (title ? `${title} - ${appName}` : appName),
    strictMode: true,
    layout: (name) => (name.startsWith('admin/') ? AdminShell : null),
    withApp(app) {
        return (
            <ConfigProvider theme={sampickleTheme}>
                <AntApp>{app}</AntApp>
            </ConfigProvider>
        );
    },
    progress: {
        color: '#10B981',
    },
});
