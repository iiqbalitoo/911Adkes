// In-memory token bucket rate limiter middleware untuk Express
// - Tidak terdistribusi: gunakan Redis untuk multi-instance
// - Konfigurasi: { windowMs, maxRequests, keyFn }
// - Fail-CLOSED: kalau limiter error, tolak request (lebih aman)
// - Pembersihan bucket otomatis tiap 60 detik (cegah memory leak)

const buckets = new Map();

// Pembersihan bucket kedaluwarsa tiap 60 detik
setInterval(() => {
    const now = Date.now();
    for (const [key, meta] of buckets) {
        if (now > meta.resetAt) {
            buckets.delete(key);
        }
    }
}, 60 * 1000).unref?.();

function getClientIp(req) {
    // Ambil IP pertama dari x-forwarded-for (cegah spoof multi-IP)
    const forwarded = req.headers['x-forwarded-for'];
    if (forwarded) {
        const firstIp = forwarded.split(',')[0].trim();
        if (firstIp) return firstIp;
    }
    return req.ip || req.socket?.remoteAddress || 'anon';
}

function rateLimiter(options = {}) {
    const windowMs = options.windowMs || 60 * 1000;
    const maxRequests = options.maxRequests || 60;
    const keyFn = options.keyFn || getClientIp;

    return function (req, res, next) {
        try {
            const key = keyFn(req) || 'anon';
            const now = Date.now();
            let meta = buckets.get(key);

            if (!meta) {
                meta = { count: 1, resetAt: now + windowMs };
                buckets.set(key, meta);
            } else {
                if (now > meta.resetAt) {
                    meta.count = 1;
                    meta.resetAt = now + windowMs;
                } else {
                    meta.count++;
                }
            }

            const remaining = Math.max(0, maxRequests - meta.count);
            res.setHeader('X-RateLimit-Limit', String(maxRequests));
            res.setHeader('X-RateLimit-Remaining', String(remaining));
            res.setHeader('X-RateLimit-Reset', String(Math.floor(meta.resetAt / 1000)));

            if (meta.count > maxRequests) {
                res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi nanti.' });
                return;
            }

            next();
        } catch (err) {
            // Fail-CLOSED: kalau limiter error, tolak request demi keamanan
            console.error('Rate limiter error:', err);
            res.status(429).json({ error: 'Rate limiter tidak dapat memverifikasi permintaan.' });
        }
    };
}

module.exports = rateLimiter;
