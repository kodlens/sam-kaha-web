<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\File;
use Symfony\Component\HttpFoundation\StreamedResponse;

class QzSecurityController extends Controller
{
    /**
     * Return the PEM public certificate for QZ Tray (`qz.security.setCertificatePromise`).
     */
    public function certificate(): Response
    {
        ['cert' => $cert] = $this->ensureKeyPair();

        return response($cert, 200, [
            'Content-Type' => 'text/plain; charset=UTF-8',
            'Cache-Control' => 'no-store',
        ]);
    }

    /**
     * Download the `.crt` file for one-time import into QZ Tray -> Advanced -> Site Manager.
     */
    public function downloadCertificate(): StreamedResponse
    {
        ['cert' => $cert] = $this->ensureKeyPair();

        return response()->streamDownload(function () use ($cert): void {
            echo $cert;
        }, 'sampos-qz-certificate.crt', [
            'Content-Type' => 'application/x-x509-ca-cert',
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
     * Ensure a persistent self-signed X.509 certificate + RSA-2048 private key exist.
     *
     * @return array{cert: string, key: string}
     */
    private function ensureKeyPair(): array
    {
        $dir = storage_path('app/qz');
        $certPath = $dir.DIRECTORY_SEPARATOR.'sampos-qz.crt';
        $keyPath = $dir.DIRECTORY_SEPARATOR.'sampos-qz.key';

        if (File::exists($certPath) && File::exists($keyPath)) {
            return [
                'cert' => (string) File::get($certPath),
                'key' => (string) File::get($keyPath),
            ];
        }

        File::ensureDirectoryExists($dir);
        $gitignorePath = $dir.DIRECTORY_SEPARATOR.'.gitignore';
        if (! File::exists($gitignorePath)) {
            File::put($gitignorePath, "*\n!.gitignore\n");
        }

        $options = [
            'private_key_bits' => 2048,
            'private_key_type' => OPENSSL_KEYTYPE_RSA,
            'digest_alg' => 'sha512',
        ];

        $opensslCnf = $this->resolveOpenSslConfigPath();
        if ($opensslCnf !== null) {
            $options['config'] = $opensslCnf;
        }

        $privKey = @openssl_pkey_new($options);
        if (! $privKey) {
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
            return ['cert' => '', 'key' => ''];
        }

        $x509 = @openssl_csr_sign($csr, null, $privKey, 3650, $options);
        if (! $x509) {
            return ['cert' => '', 'key' => ''];
        }

        $certOut = '';
        $keyOut = '';
        @openssl_x509_export($x509, $certOut);
        @openssl_pkey_export($privKey, $keyOut, null, $options);

        if ($certOut !== '' && $keyOut !== '') {
            File::put($certPath, $certOut);
            File::put($keyPath, $keyOut);
        }

        return [
            'cert' => $certOut,
            'key' => $keyOut,
        ];
    }

    private function resolveOpenSslConfigPath(): ?string
    {
        $phpDir = dirname(PHP_BINARY);
        $candidates = array_filter([
            getenv('OPENSSL_CONF') ?: null,
            $phpDir.DIRECTORY_SEPARATOR.'extras'.DIRECTORY_SEPARATOR.'ssl'.DIRECTORY_SEPARATOR.'openssl.cnf',
            $phpDir.DIRECTORY_SEPARATOR.'openssl.cnf',
            'C:\\php\\extras\\ssl\\openssl.cnf',
        ]);

        foreach ($candidates as $path) {
            if (is_string($path) && is_file($path)) {
                return $path;
            }
        }

        return null;
    }
}
