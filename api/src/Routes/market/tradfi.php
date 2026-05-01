<?php
declare(strict_types=1);

/**
 * GET /api/market/tradfi
 *
 * Returns a curated list of traditional-finance assets (stocks, commodities,
 * forex) with live prices, used by the dashboard market table when the user
 * has the "trades" feature enabled.
 *
 * Symbols are fetched in a single batch from Yahoo Finance's public quote
 * endpoint and cached on disk for 60 seconds.
 *
 * 200: { assets: [ { id, asset, ticker, category, icon, price, change, balance } ],
 *        cached_at, source }
 * 502: upstream unavailable AND no cached fallback
 */

$catalog = [
    // ------- Stocks -------
    ['id' => 'stk-aapl',  'symbol' => 'AAPL',  'asset' => 'Apple',         'ticker' => 'AAPL',  'category' => 'stocks', 'icon' => 'https://logo.clearbit.com/apple.com'],
    ['id' => 'stk-msft',  'symbol' => 'MSFT',  'asset' => 'Microsoft',     'ticker' => 'MSFT',  'category' => 'stocks', 'icon' => 'https://logo.clearbit.com/microsoft.com'],
    ['id' => 'stk-nvda',  'symbol' => 'NVDA',  'asset' => 'NVIDIA',        'ticker' => 'NVDA',  'category' => 'stocks', 'icon' => 'https://logo.clearbit.com/nvidia.com'],
    ['id' => 'stk-googl', 'symbol' => 'GOOGL', 'asset' => 'Alphabet',      'ticker' => 'GOOGL', 'category' => 'stocks', 'icon' => 'https://logo.clearbit.com/abc.xyz'],
    ['id' => 'stk-amzn',  'symbol' => 'AMZN',  'asset' => 'Amazon',        'ticker' => 'AMZN',  'category' => 'stocks', 'icon' => 'https://logo.clearbit.com/amazon.com'],
    ['id' => 'stk-tsla',  'symbol' => 'TSLA',  'asset' => 'Tesla',         'ticker' => 'TSLA',  'category' => 'stocks', 'icon' => 'https://logo.clearbit.com/tesla.com'],
    ['id' => 'stk-meta',  'symbol' => 'META',  'asset' => 'Meta',          'ticker' => 'META',  'category' => 'stocks', 'icon' => 'https://logo.clearbit.com/meta.com'],
    ['id' => 'stk-nflx',  'symbol' => 'NFLX',  'asset' => 'Netflix',       'ticker' => 'NFLX',  'category' => 'stocks', 'icon' => 'https://logo.clearbit.com/netflix.com'],

    // ------- Commodities (Yahoo continuous-contract symbols) -------
    ['id' => 'com-gold',   'symbol' => 'GC=F', 'asset' => 'Gold',          'ticker' => 'XAU',  'category' => 'commodities', 'icon' => 'https://placehold.co/64x64/f1c40f/000?text=Au'],
    ['id' => 'com-silver', 'symbol' => 'SI=F', 'asset' => 'Silver',        'ticker' => 'XAG',  'category' => 'commodities', 'icon' => 'https://placehold.co/64x64/bdc3c7/000?text=Ag'],
    ['id' => 'com-oil',    'symbol' => 'CL=F', 'asset' => 'Crude Oil',     'ticker' => 'OIL',  'category' => 'commodities', 'icon' => 'https://placehold.co/64x64/2c3e50/fff?text=Oil'],
    ['id' => 'com-natgas', 'symbol' => 'NG=F', 'asset' => 'Natural Gas',   'ticker' => 'NG',   'category' => 'commodities', 'icon' => 'https://placehold.co/64x64/3498db/fff?text=NG'],
    ['id' => 'com-copper', 'symbol' => 'HG=F', 'asset' => 'Copper',        'ticker' => 'HG',   'category' => 'commodities', 'icon' => 'https://placehold.co/64x64/b87333/fff?text=Cu'],

    // ------- Forex -------
    ['id' => 'fx-eurusd', 'symbol' => 'EURUSD=X', 'asset' => 'Euro / US Dollar',         'ticker' => 'EUR/USD', 'category' => 'forex', 'icon' => 'https://placehold.co/64x64/003399/ffcc00?text=EU'],
    ['id' => 'fx-gbpusd', 'symbol' => 'GBPUSD=X', 'asset' => 'British Pound / US Dollar', 'ticker' => 'GBP/USD', 'category' => 'forex', 'icon' => 'https://placehold.co/64x64/cf142b/fff?text=GB'],
    ['id' => 'fx-usdjpy', 'symbol' => 'JPY=X',    'asset' => 'US Dollar / Japanese Yen',  'ticker' => 'USD/JPY', 'category' => 'forex', 'icon' => 'https://placehold.co/64x64/bc002d/fff?text=JP'],
    ['id' => 'fx-audusd', 'symbol' => 'AUDUSD=X', 'asset' => 'Australian Dollar / USD',   'ticker' => 'AUD/USD', 'category' => 'forex', 'icon' => 'https://placehold.co/64x64/00008b/fff?text=AU'],
    ['id' => 'fx-usdcad', 'symbol' => 'CAD=X',    'asset' => 'US Dollar / Canadian Dollar','ticker' => 'USD/CAD', 'category' => 'forex', 'icon' => 'https://placehold.co/64x64/d52b1e/fff?text=CA'],
];

$cacheDir  = CIQ_STORAGE . '/cache';
$cacheFile = $cacheDir . '/tradfi_v1.json';
$cacheTtl  = 60; // seconds

if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0775, true);
}

$serveCached = function () use ($cacheFile) {
    $cached = @file_get_contents($cacheFile);
    if ($cached !== false) {
        header('Content-Type: application/json');
        header('X-Cache: HIT');
        echo $cached;
        return true;
    }
    return false;
};

if (is_file($cacheFile) && (time() - filemtime($cacheFile)) < $cacheTtl) {
    if ($serveCached()) return;
}

// Yahoo's v7/quote endpoint now requires session cookies, so we batch the
// per-symbol v8/chart endpoint in parallel with curl_multi instead.
$mh = curl_multi_init();
$handles = [];
foreach ($catalog as $i => $entry) {
    $url = 'https://query1.finance.yahoo.com/v8/finance/chart/' . rawurlencode($entry['symbol'])
         . '?interval=1d&range=2d';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 6,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_HTTPHEADER     => [
            'Accept: application/json',
            'User-Agent: Mozilla/5.0 (compatible; ChainIQ/1.0)',
        ],
    ]);
    curl_multi_add_handle($mh, $ch);
    $handles[$i] = $ch;
}

$running = null;
do {
    curl_multi_exec($mh, $running);
    if ($running) curl_multi_select($mh, 0.1);
} while ($running > 0);

$assets = [];
$gotAny = false;
foreach ($catalog as $i => $entry) {
    $ch    = $handles[$i];
    $body  = curl_multi_getcontent($ch);
    $code  = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_multi_remove_handle($mh, $ch);
    curl_close($ch);

    $price  = 0;
    $change = 0;
    if ($body !== false && $code < 400) {
        $data   = json_decode($body, true);
        $result = $data['chart']['result'][0] ?? null;
        if ($result) {
            $meta  = $result['meta'] ?? [];
            $price = isset($meta['regularMarketPrice']) ? (float)$meta['regularMarketPrice'] : 0;
            $prev  = isset($meta['chartPreviousClose']) ? (float)$meta['chartPreviousClose'] : 0;
            if ($prev > 0 && $price > 0) {
                $change = (($price - $prev) / $prev) * 100;
                $gotAny = true;
            }
        }
    }

    $assets[] = [
        'id'       => $entry['id'],
        'asset'    => $entry['asset'],
        'ticker'   => $entry['ticker'],
        'category' => $entry['category'],
        'icon'     => $entry['icon'],
        'price'    => $price,
        'change'   => $change,
        'balance'  => 0,
    ];
}
curl_multi_close($mh);

if (!$gotAny && is_file($cacheFile)) {
    $cached = @file_get_contents($cacheFile);
    if ($cached !== false) {
        header('Content-Type: application/json');
        header('X-Cache: STALE');
        echo $cached;
        return;
    }
}

$out = [
    'assets'    => $assets,
    'source'    => 'yahoo',
    'cached_at' => gmdate('Y-m-d\TH:i:s\Z'),
];

@file_put_contents($cacheFile, json_encode($out));

header('Content-Type: application/json');
header('X-Cache: MISS');
echo json_encode($out);
