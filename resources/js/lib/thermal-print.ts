/**
 * Prints a 58mm thermal slip element inside a clean, isolated offscreen iframe.
 *
 * - Renders at 48mm printable width (standard 384-dot / 203-DPI 58mm printhead)
 *   so Chrome/Edge prints 1:1 at 100% scale without downscaling.
 * - Preserves the classic monospace receipt look using crisp sans-monospace
 *   ('Consolas', 'Lucida Console') in solid #000000 with medium-bold strokes.
 * - Measures the exact rendered slip height in millimeters and injects valid
 *   `@page { size: 58mm <height>mm; margin: 0mm; }` so the printer stops right
 *   after the footer instead of feeding a 297mm blank tail.
 */
export function printThermalElement(
    element: HTMLElement | null,
    documentTitle = 'Sales Order',
): void {
    if (!element || typeof window === 'undefined') {
        window.print();
        return;
    }

    const existing = document.getElementById('sampos-thermal-print-frame');
    if (existing) {
        existing.remove();
    }

    const iframe = document.createElement('iframe');
    iframe.id = 'sampos-thermal-print-frame';
    iframe.setAttribute('aria-hidden', 'true');
    Object.assign(iframe.style, {
        position: 'fixed',
        right: '0',
        bottom: '0',
        width: '48mm',
        height: '1px',
        border: '0',
        opacity: '0',
        pointerEvents: 'none',
        zIndex: '-9999',
    });

    document.body.appendChild(iframe);

    const iframeWin = iframe.contentWindow;
    const iframeDoc = iframe.contentDocument || iframeWin?.document;

    if (!iframeWin || !iframeDoc) {
        iframe.remove();
        window.print();
        return;
    }

    iframeDoc.open();
    iframeDoc.write(
        '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>',
    );
    iframeDoc.close();
    iframeDoc.title = documentTitle;

    const linkPromises: Promise<void>[] = [];
    const headNodes = document.head.querySelectorAll(
        'link[rel="stylesheet"], style:not([data-thermal-fallback])',
    );

    headNodes.forEach((node) => {
        if (node.tagName.toLowerCase() === 'link') {
            const srcLink = node as HTMLLinkElement;
            const link = iframeDoc.createElement('link');
            link.rel = 'stylesheet';
            link.href = srcLink.href;
            linkPromises.push(
                new Promise<void>((resolve) => {
                    link.onload = () => resolve();
                    link.onerror = () => resolve();
                }),
            );
            iframeDoc.head.appendChild(link);
        } else {
            const styleClone = node.cloneNode(true) as HTMLStyleElement;
            iframeDoc.head.appendChild(styleClone);
        }
    });

    const baseThermalStyle = iframeDoc.createElement('style');
    baseThermalStyle.textContent = `
        *, *::before, *::after {
            box-sizing: border-box !important;
            color: #000000 !important;
            background: transparent !important;
            box-shadow: none !important;
            text-shadow: none !important;
            border-radius: 0 !important;
            border-color: #000000 !important;
            font-family: Consolas, 'Lucida Console', ui-monospace, monospace !important;
            -webkit-font-smoothing: none !important;
        }
        html, body {
            margin: 0 !important;
            padding: 0 !important;
            width: 48mm !important;
            max-width: 48mm !important;
            min-height: 0 !important;
            height: auto !important;
            background: #ffffff !important;
            color: #000000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            overflow: visible !important;
        }
        #printable-pos-receipt,
        #printable-shift-slip {
            width: 48mm !important;
            max-width: 48mm !important;
            margin: 0 !important;
            padding: 0.5mm 0.5mm 1mm 0.5mm !important;
            border: 0 !important;
            outline: none !important;
            background: #ffffff !important;
            font-weight: 600 !important;
            line-height: 1.15 !important;
        }
    `;
    iframeDoc.head.appendChild(baseThermalStyle);

    const clone = element.cloneNode(true) as HTMLElement;
    iframeDoc.body.appendChild(clone);

    const timeoutPromise = new Promise<void>((resolve) => {
        window.setTimeout(resolve, 250);
    });

    void Promise.race([
        Promise.all(linkPromises).then(() => undefined),
        timeoutPromise,
    ]).then(() => {
        const rect = clone.getBoundingClientRect();
        const pxPerMm = 96 / 25.4;
        const measuredMm = Math.ceil(rect.height / pxPerMm) + 2;
        const pageHeightMm = Math.max(60, measuredMm);

        const pageRuleStyle = iframeDoc.createElement('style');
        pageRuleStyle.textContent = `
            @page {
                size: 58mm ${pageHeightMm}mm;
                margin: 0mm;
            }
        `;
        iframeDoc.head.appendChild(pageRuleStyle);

        const cleanup = () => {
            window.setTimeout(() => {
                iframe.remove();
            }, 500);
        };

        iframeWin.addEventListener('afterprint', cleanup, { once: true });

        window.setTimeout(() => {
            iframeWin.focus();
            iframeWin.print();
            window.setTimeout(() => {
                if (document.body.contains(iframe)) {
                    iframe.remove();
                }
            }, 60000);
        }, 30);
    });
}
