declare module 'qz-tray' {
    export interface QzConnectOptions {
        host?: string | string[];
        usingSecure?: boolean;
        retries?: number;
        delay?: number;
    }

    export interface QzConfigOptions {
        altPrinting?: boolean;
        encoding?: string | null;
        endOfDoc?: string | null;
        perSpool?: number;
        copies?: number;
        jobName?: string | null;
    }

    export interface QzPrinterConfig {
        setPrinter(printer: string | { name: string }): void;
    }

    export interface QzRawPrintData {
        type: 'raw';
        format?: 'command' | 'plain' | 'base64' | 'hex';
        flavor?: 'plain' | 'hex' | 'base64';
        data: string;
        options?: Record<string, unknown>;
    }

    export interface QzSerialOptions {
        baudRate?: number;
        dataBits?: number;
        stopBits?: string | number;
        parity?: 'NONE' | 'EVEN' | 'ODD' | 'MARK' | 'SPACE';
        flowControl?: 'NONE' | 'XONXOFF' | 'RTSCTS';
        encoding?: string;
    }

    export type QzPrintItem = string | QzRawPrintData;

    const qz: {
        version: string;
        websocket: {
            connect(options?: QzConnectOptions): Promise<void>;
            disconnect(): Promise<void>;
            isActive(): boolean;
        };
        printers: {
            find(query?: string): Promise<string | string[]>;
            getDefault(): Promise<string>;
        };
        serial: {
            findPorts(): Promise<string[]>;
            openPort(port: string, options?: QzSerialOptions): Promise<void>;
            sendData(
                port: string,
                data:
                    | string
                    | { type?: 'PLAIN' | 'HEX' | 'BASE64'; data: string },
                options?: QzSerialOptions,
            ): Promise<void>;
            closePort(port: string): Promise<void>;
        };
        configs: {
            create(
                printer: string | { name: string } | null,
                options?: QzConfigOptions,
            ): QzPrinterConfig;
        };
        print(config: QzPrinterConfig, data: QzPrintItem[]): Promise<void>;
        security: {
            setCertificatePromise(
                fn: (
                    resolve: (cert?: string) => void,
                    reject: (err?: unknown) => void,
                ) => void,
            ): void;
            setSignatureAlgorithm(
                algorithm: 'SHA1' | 'SHA256' | 'SHA512',
            ): void;
            setSignaturePromise(
                fn: (
                    toSign: string,
                ) => (
                    resolve: (signature?: string) => void,
                    reject: (err?: unknown) => void,
                ) => void,
            ): void;
        };
    };

    export default qz;
}
