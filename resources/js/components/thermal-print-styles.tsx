import React from 'react';

export default function ThermalPrintStyles() {
    return (
        <style data-thermal-fallback="true">{`
            @media print {
                @page {
                    margin: 0mm;
                }
                html, body {
                    width: 48mm !important;
                    min-width: 0 !important;
                    max-width: 48mm !important;
                    margin: 0 !important;
                    padding: 0 !important;
                    background: #ffffff !important;
                    color: #000000 !important;
                    height: fit-content !important;
                    min-height: 0 !important;
                    max-height: none !important;
                    overflow: visible !important;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }
                body > *:not(:has(#printable-pos-receipt, #printable-shift-slip)),
                #app,
                .no-print,
                .ant-modal-mask,
                .ant-modal-header,
                .ant-modal-close,
                .ant-modal-footer {
                    display: none !important;
                }
                .ant-modal-root,
                .ant-modal-wrap,
                .ant-modal,
                .ant-modal-container,
                .ant-modal-content,
                .ant-modal-body,
                .thermal-slip-wrapper {
                    position: static !important;
                    display: block !important;
                    width: 48mm !important;
                    max-width: 48mm !important;
                    min-width: 0 !important;
                    height: fit-content !important;
                    min-height: 0 !important;
                    max-height: none !important;
                    margin: 0 !important;
                    padding: 0 !important;
                    border: 0 !important;
                    border-width: 0 !important;
                    border-radius: 0 !important;
                    box-shadow: none !important;
                    outline: none !important;
                    background: #ffffff !important;
                    overflow: visible !important;
                    transform: none !important;
                }
                #printable-pos-receipt,
                #printable-shift-slip {
                    width: 48mm !important;
                    max-width: 48mm !important;
                    height: fit-content !important;
                    margin: 0 !important;
                    padding: 0.5mm 0.5mm 1mm 0.5mm !important;
                    border: 0 !important;
                    border-width: 0 !important;
                    border-radius: 0 !important;
                    box-shadow: none !important;
                    outline: none !important;
                    background: #ffffff !important;
                    color: #000000 !important;
                    font-family: Consolas, 'Lucida Console', ui-monospace, monospace !important;
                    font-weight: 600 !important;
                    line-height: 1.15 !important;
                    box-sizing: border-box !important;
                }
                #printable-pos-receipt *,
                #printable-shift-slip * {
                    color: #000000 !important;
                    background: transparent !important;
                    box-shadow: none !important;
                    border-radius: 0 !important;
                    border-color: #000000 !important;
                    font-family: Consolas, 'Lucida Console', ui-monospace, monospace !important;
                    -webkit-font-smoothing: none !important;
                }
            }
        `}</style>
    );
}
