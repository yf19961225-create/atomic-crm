<?php
// Independent of customer-facing routes and the CMS session. No query input.
declare(strict_types=1);
header('Cache-Control: private, no-store');
header('Cloudflare-CDN-Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');
header('X-Content-Type-Options: nosniff');
$dir = dirname(__DIR__, 2) . '/romiku-private/crm-catalog-v1/';
$key = trim((string) @file_get_contents($dir . 'key'));
if ($_SERVER['REQUEST_METHOD'] !== 'GET' || $key === '' ||
    !hash_equals($key, $_SERVER['HTTP_X_ROMIKU_CATALOG_KEY'] ?? '')) {
    http_response_code(404);
    exit;
}
$file = @fopen($dir . 'catalog.json.gz', 'rb');
if (!$file) {
    http_response_code(503);
    exit;
}
// Stream one complete generation, even if a new release replaces it concurrently.
header('Content-Type: application/json; charset=utf-8');
header('Content-Encoding: gzip');
fpassthru($file);
