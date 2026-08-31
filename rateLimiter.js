// Simple in-memory token bucket rate limiter middleware for Express
// - Not distributed: use Redis or similar for multi-instance deployments
// - Configure by passing options: {windowMs, maxRequests}

const buckets = new Map();

function rateLimiter(options = {}) {
  const windowMs = options.windowMs || 60 * 1000; // 1 minute
  const maxRequests = options.maxRequests || 60; // 60 requests per window per key
  const keyFn = options.keyFn || ((req) => req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress);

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
        res.status(429).json({ error: 'Too many requests' });
        return;
      }

      next();
    } catch (err) {
      // Fail-open: if limiter crashes, don't block traffic
      console.error('Rate limiter error:', err);
      next();
    }
  };
}

module.exports = rateLimiter;
