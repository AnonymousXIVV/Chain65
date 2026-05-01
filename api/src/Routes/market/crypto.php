<?php
declare(strict_types=1);

/**
 * GET /api/market/crypto?ids=bitcoin,ethereum,solana,...
 *
 * Server-side proxy for CoinGecko `/coins/markets` so the admin panel can
 * fetch live prices without exposing the upstream from the browser (and so
 * we can cache results for 30s to stay well within the free-tier rate limit).
 *
 * The frontend talks to CoinGecko directly from the user portal already, so
 * this endpoint is mainly for the admin panel and any server-side renders.
 *
 * 200: { coins: [ { id, symbol, name, current_price, price_change_percentage_24h,
 *                   market_cap, total_volume, image } ], cached_at, source }
 * 400: missing/invalid ids
 * 502: upstream failure with no cached fallback
 */

$ids = trim((string)($_GET['ids'] ?? ''));
if ($ids === '') {
    ciq_error('bad_request', 'ids query param is required (comma-separated CoinGecko ids)', 400);
}
// Allow only safe characters; CoinGecko ids are lowercase a-z0-9- separated by commas.
if (!preg_match('/^[a-z0-9,\-]{1,512}$/', $ids)) {
    ciq_error('bad_request', 'ids contains invalid characters', 400);
}

// Normalise + de-dup so the cache key is stable.
$idList = array_values(array_unique(array_filter(array_map('trim', explode(',', $ids)))));
sort($idList);
$normalised = implode(',', $idList);

$cacheDir  = CIQ_STORAGE . '/cache';
$cacheKey  = substr(sha1($normalised), 0, 16);
$cacheFile = $cacheDir . '/crypto_' . $cacheKey . '.json';
$cacheTtl  = 30; // seconds

if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0775, true);
}

if (is_file($cacheFile) && (time() - filemtime($cacheFile)) < $cacheTtl) {
    $cached = @file_get_contents($cacheFile);
    if ($cached !== false) {
        header('Content-Type: application/json');
        header('X-Cache: HIT');
        echo $cached;
        return;
    }
}

$url = 'https://api.coingecko.com/api/v3/coins/markets'
     . '?vs_currency=usd&ids=' . rawurlencode($normalised)
     . '&order=market_cap_desc&per_page=' . count($idList)
     . '&page=1&sparkline=false';

$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT        => 8,
    CURLOPT_CONNECTTIMEOUT => 4,
    CURLOPT_FOLLOWLOCATION => true,
    CURLOPT_HTTPHEADER     => [
        'Accept: application/json',
        'User-Agent: ChainIQ/1.0 (+server)',
    ],
]);
$raw  = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($raw === false || $code >= 400) {
    if (is_file($cacheFile)) {
        $stale = @file_get_contents($cacheFile);
        if ($stale !== false) {
            header('Content-Type: application/json');
            header('X-Cache: STALE');
            echo $stale;
            return;
        }
    }
    ciq_error('bad_gateway', 'CoinGecko upstream unavailable', 502);
}

$markets = json_decode($raw, true);
if (!is_array($markets)) {
    ciq_error('bad_gateway', 'CoinGecko returned malformed payload', 502);
}

$coins = array_map(function ($m) {
    return [
        'id'                            => $m['id']            ?? null,
        'symbol'                        => isset($m['symbol']) ? strtoupper((string)$m['symbol']) : null,
        'name'                          => $m['name']          ?? null,
        'current_price'                 => isset($m['current_price'])              ? (float)$m['current_price']              : null,
        'price_change_percentage_24h'   => isset($m['price_change_percentage_24h']) ? (float)$m['price_change_percentage_24h'] : null,
        'market_cap'                    => isset($m['market_cap'])   ? (float)$m['market_cap']   : null,
        'total_volume'                  => isset($m['total_volume']) ? (float)$m['total_volume'] : null,
        'image'                         => $m['image'] ?? null,
    ];
}, $markets);

$out = [
    'coins'     => $coins,
    'source'    => 'coingecko',
    'cached_at' => gmdate('Y-m-d\TH:i:s\Z'),
];

@file_put_contents($cacheFile, json_encode($out));

header('Content-Type: application/json');
header('X-Cache: MISS');
echo json_encode($out);
