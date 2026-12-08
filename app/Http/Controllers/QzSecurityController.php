<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\File;
use Throwable;

class QzSecurityController extends Controller
{
    /**
     * Return the PEM public certificate for QZ Tray (`qz.security.setCertificatePromise`).
     */
    public function certificate(): Response
    {
        ['cert' => $cert] = $this->ensureKeyPair();

        if ($cert === '') {
            $reason = extension_loaded('openssl')
                ? 'Unable to generate QZ Tray certificate via OpenSSL.'
                : 'PHP openssl extension is disabled in php.ini (uncomment extension=openssl).';

            return response($reason, 500, [
                'Content-Type' => 'text/plain; charset=UTF-8',
                'Cache-Control' => 'no-store',
            ]);
        }

        return response($cert, 200, [
            'Content-Type' => 'text/plain; charset=UTF-8',
            'Cache-Control' => 'no-store',
        ]);
    }

    /**
     * Download `override.crt` for one-time installation into QZ Tray.
     */
    public function downloadCertificate(): Response
    {
        ['cert' => $cert] = $this->ensureKeyPair();

        if ($cert === '') {
            $reason = extension_loaded('openssl')
                ? 'Unable to generate QZ Tray certificate via OpenSSL.'
                : 'PHP openssl extension is disabled in php.ini (uncomment extension=openssl).';

            return response($reason, 500, [
                'Content-Type' => 'text/plain; charset=UTF-8',
                'Cache-Control' => 'no-store',
            ]);
        }

        return response($cert, 200, [
            'Content-Type' => 'application/x-x509-ca-cert',
            'Content-Disposition' => 'attachment; filename="override.crt"',
            'Content-Length' => (string) strlen($cert),
            'Cache-Control' => 'no-store',
        ]);
    }

    /**
     * Sign QZ Tray request payload (`qz.security.setSignaturePromise`) using SHA-512.
     */
    public function sign(Request $request): Response
    {
        $validated = $request->validate([
            'toSign' => ['required', 'string'],
        ]);

        ['key' => $keyPem] = $this->ensureKeyPair();

        if ($keyPem === '') {
            return response('', 500);
        }

        $privateKey = openssl_pkey_get_private($keyPem);
        if (! $privateKey) {
            return response('', 500);
        }

        $signature = '';
        $ok = openssl_sign($validated['toSign'], $signature, $privateKey, OPENSSL_ALGO_SHA512);

        if (! $ok) {
            return response('', 500);
        }

        return response(base64_encode($signature), 200, [
            'Content-Type' => 'text/plain; charset=UTF-8',
            'Cache-Control' => 'no-store',
        ]);
    }

    /**
     * Ensure a persistent self-signed X.509 v3 CA certificate + RSA-2048 private key exist.
     *
     * @return array{cert: string, key: string}
     */
    private function ensureKeyPair(): array
    {
        $configuredCert = $this->decodePemSetting(config('services.qz.certificate'));
        $configuredKey = $this->decodePemSetting(config('services.qz.private_key'));

        if (
            str_contains($configuredCert, 'BEGIN CERTIFICATE') &&
            str_contains($configuredKey, 'PRIVATE KEY')
        ) {
            return [
                'cert' => $configuredCert,
                'key' => $configuredKey,
            ];
        }

        $dir = $this->resolveWritableQzDirectory();
        $certPath = $dir.DIRECTORY_SEPARATOR.'sampos-qz.crt';
        $overridePath = $dir.DIRECTORY_SEPARATOR.'override.crt';
        $keyPath = $dir.DIRECTORY_SEPARATOR.'sampos-qz.key';

        if (File::exists($certPath) && File::exists($keyPath)) {
            $cert = (string) File::get($certPath);
            $key = (string) File::get($keyPath);

            if ($cert !== '' && $key !== '') {
                if (! File::exists($overridePath)) {
                    @file_put_contents($overridePath, $cert);
                }

                return [
                    'cert' => $cert,
                    'key' => $key,
                ];
            }
        }

        $opensslCnf = $this->ensureOpenSslConfigFile($dir);

        $options = [
            'private_key_bits' => 2048,
            'private_key_type' => OPENSSL_KEYTYPE_RSA,
            'digest_alg' => 'sha512',
            'x509_extensions' => 'v3_ca',
            'config' => $opensslCnf,
        ];

        $this->drainOpenSslErrors();

        $privKey = @openssl_pkey_new($options);
        if (! $privKey) {
            $this->drainOpenSslErrors();

            return ['cert' => '', 'key' => ''];
        }

        $dn = [
            'countryName' => 'PH',
            'stateOrProvinceName' => 'Lanao del Norte',
            'localityName' => 'Lala',
            'organizationName' => 'SamPOS',
            'organizationalUnitName' => 'POS Thermal Printing',
            'commonName' => 'SamPOS Local QZ Bridge',
        ];

        $csr = @openssl_csr_new($dn, $privKey, $options);
        if (! $csr) {
            $this->drainOpenSslErrors();

            return ['cert' => '', 'key' => ''];
        }

        $x509 = @openssl_csr_sign($csr, null, $privKey, 3650, $options);
        if (! $x509) {
            $this->drainOpenSslErrors();

            return ['cert' => '', 'key' => ''];
        }

        $certOut = '';
        $keyOut = '';
        @openssl_x509_export($x509, $certOut);
        @openssl_pkey_export($privKey, $keyOut, null, $options);
        $this->drainOpenSslErrors();

        if ($certOut !== '' && $keyOut !== '') {
            @file_put_contents($certPath, $certOut);
            @file_put_contents($overridePath, $certOut);
            @file_put_contents($keyPath, $keyOut);
        }

        return [
            'cert' => $certOut,
            'key' => $keyOut,
        ];
    }

    private function resolveWritableQzDirectory(): string
    {
        $primary = storage_path('app/qz');

        try {
            File::ensureDirectoryExists($primary);
            $gitignorePath = $primary.DIRECTORY_SEPARATOR.'.gitignore';
            if (! File::exists($gitignorePath)) {
                File::put($gitignorePath, "*\n!.gitignore\n");
            }

            if (is_writable($primary)) {
                return $primary;
            }
        } catch (Throwable) {
            // Fall through to system temp directory if storage is read-only.
        }

        $fallback = sys_get_temp_dir().DIRECTORY_SEPARATOR.'sampos-qz';
        if (! is_dir($fallback)) {
            @mkdir($fallback, 0755, true);
        }

        return $fallback;
    }

    /**
     * Write a self-contained OpenSSL configuration with X.509 v3 CA extensions
     * required by QZ Tray (`override.crt` trust anchor) so certificate generation
     * succeeds even when Windows/Apache/Docker lacks a system `openssl.cnf`.
     */
    private function ensureOpenSslConfigFile(string $dir): string
    {
        $cnfPath = $dir.DIRECTORY_SEPARATOR.'openssl.cnf';

        if (! is_file($cnfPath)) {
            $contents = implode("\n", [
                '[ req ]',
                'default_bits = 2048',
                'default_md = sha512',
                'distinguished_name = req_distinguished_name',
                'x509_extensions = v3_ca',
                'prompt = no',
                '',
                '[ req_distinguished_name ]',
                'C = PH',
                'ST = Lanao del Norte',
                'L = Lala',
                'O = SamPOS',
                'OU = POS Thermal Printing',
                'CN = SamPOS Local QZ Bridge',
                '',
                '[ v3_ca ]',
                'subjectKeyIdentifier = hash',
                'authorityKeyIdentifier = keyid:always,issuer',
                'basicConstraints = critical, CA:TRUE',
                'keyUsage = critical, digitalSignature, keyEncipherment, cRLSign, keyCertSign',
                '',
            ]);

            @file_put_contents($cnfPath, $contents);
        }

        return $cnfPath;
    }

    private function decodePemSetting(mixed $raw): string
    {
        if (! is_string($raw) || trim($raw) === '') {
            return '';
        }

        $trimmed = trim($raw);
        if (str_contains($trimmed, '-----BEGIN ')) {
            return str_replace('\\n', "\n", $trimmed);
        }

        $decoded = base64_decode($trimmed, true);

        return is_string($decoded) ? trim($decoded) : '';
    }

    private function drainOpenSslErrors(): void
    {
        while (openssl_error_string() !== false) {
            // Clear OpenSSL thread error queue.
        }
    }
}
