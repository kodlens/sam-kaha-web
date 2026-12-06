/**
 * Reads a named cookie from `document.cookie` and URL-decodes its value.
 */
function readCookie(name: string): string | null {
    if (typeof document === 'undefined' || !document.cookie) {
        return null;
    }

    const prefix = `${name}=`;
    const parts = document.cookie.split(';');

    for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed.startsWith(prefix)) {
            const raw = trimmed.slice(prefix.length);
            if (!raw) return null;
            try {
                return decodeURIComponent(raw);
            } catch {
                return raw;
            }
        }
    }

    return null;
}

/**
 * Returns the freshest CSRF header for manual `fetch()` calls.
 *
 * Prefers Laravel's live `XSRF-TOKEN` cookie (`X-XSRF-TOKEN`), which updates
 * automatically upon login/session regeneration during Inertia SPA navigation,
 * and falls back to the synced `<meta name="csrf-token">` tag (`X-CSRF-TOKEN`).
 */
export function buildCsrfHeaders(): Record<string, string> {
    const xsrfCookie = readCookie('XSRF-TOKEN');
    if (xsrfCookie) {
        return { 'X-XSRF-TOKEN': xsrfCookie };
    }

    if (typeof document !== 'undefined') {
        const meta = document.querySelector(
            'meta[name="csrf-token"]',
        ) as HTMLMetaElement | null;
        if (meta?.content) {
            return { 'X-CSRF-TOKEN': meta.content };
        }
    }

    return {};
}
