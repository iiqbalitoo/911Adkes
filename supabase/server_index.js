// Minimal Express server skeleton for signed-upload and rate-limiting
// Placeholders: requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY to fully verify sessions and generate provider-signed URLs.

const express = require('express');
const crypto = require('crypto');
const rateLimiter = require('../rateLimiter');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(rateLimiter({ windowMs: 60 * 1000, maxRequests: 60 }));

const PORT = process.env.PORT || 8787;
const MAX_UPLOAD_SIZE = parseInt(process.env.MAX_UPLOAD_SIZE || String(5 * 1024 * 1024)); // 5 MB default
const ALLOWED_MIME = (process.env.ALLOWED_MIME || 'image/jpeg,image/png,application/pdf').split(',');

async function verifyTokenWithSupabase(token) {
  // VERIFIED: token harus diverifikasi via Supabase admin call.
  // Kalau service role key tidak ada, FAIL-CLOSED: tolak semua request.
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !SERVICE_ROLE) {
    // tidak bisa verifikasi = tolak (fail-closed, bukan fail-open)
    return { ok: false, reason: 'server_not_configured' };
  }
  if (!token) return { ok: false, reason: 'missing_token' };
  try {
    const { createClient } = require('@supabase/supabase-js');
    const sb = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    // server-side method to get user from token
    const res = await sb.auth.getUser(token);
    if (res?.error) return { ok: false, reason: res.error.message };
    return { ok: true, user: res.data.user };
  } catch (err) {
    return { ok: false, reason: err.message }; 
  }
}

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// POST /sign-upload
// Body: { filename, content_type, max_size }
// Header: Authorization: Bearer <session_jwt>
app.post('/sign-upload', async (req, res) => {
  try {
    const authHeader = req.headers['authorization'] || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : null;
    const { filename, content_type, max_size } = req.body || {};

    if (!filename || !content_type) return res.status(400).json({ error: 'filename and content_type required' });

    if (!ALLOWED_MIME.includes(content_type)) return res.status(400).json({ error: 'content_type not allowed' });

    // Verify token — fail-closed: request ditolak kalau tidak terverifikasi
    const v = await verifyTokenWithSupabase(token);
    if (!v || !v.ok) {
      const status = v?.reason === 'missing_token' ? 401 : 503;
      return res.status(status).json({ error: 'authentication_required', detail: v?.reason });
    }

    const requestedMax = parseInt(max_size || '0', 10);
    if (requestedMax > 0 && requestedMax > MAX_UPLOAD_SIZE) return res.status(400).json({ error: 'requested size exceeds limit' });

    // Create ephemeral upload token (placeholder). In production, generate signed URL from provider (S3 / Supabase Storage)
    const uploadToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes

    // Persist token mapping (in-memory skeleton; untuk prod pakai DB/Redis).
    // Prune token kedaluwarsa tiap 5 menit (cegah memory leak).
    if (!global.__UPLOAD_TOKENS) {
      global.__UPLOAD_TOKENS = new Map();
      setInterval(() => {
        const now = Date.now();
        for (const [k, v] of global.__UPLOAD_TOKENS) if (now > v.expiresAt) global.__UPLOAD_TOKENS.delete(k);
      }, 5 * 60 * 1000).unref?.();
    }
    global.__UPLOAD_TOKENS.set(uploadToken, { filename, content_type, max_size: requestedMax || MAX_UPLOAD_SIZE, expiresAt });

    // Response: caller should perform upload to provider using this token (implement provider-specific handler later)
    return res.json({ uploadToken, expiresAt, note: 'This is a placeholder token. Replace with provider-signed URL generation in production.' });
  } catch (err) {
    console.error('sign-upload error', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

app.post('/verify-upload', (req, res) => {
  // Endpoint tempat klien melaporkan upload selesai dengan uploadToken.
  const { uploadToken, objectPath } = req.body || {};
  if (!uploadToken || !objectPath) return res.status(400).json({ error: 'uploadToken and objectPath required' });

  // Validasi objectPath: cegah path traversal (.., null byte, leading slash)
  if (typeof objectPath !== 'string' || objectPath.includes('..') || objectPath.includes('\0') || objectPath.startsWith('/')) {
    return res.status(400).json({ error: 'invalid object path' });
  }

  const map = global.__UPLOAD_TOKENS || new Map();
  const entry = map.get(uploadToken);
  if (!entry) return res.status(404).json({ error: 'upload token not found or expired' });
  if (Date.now() > entry.expiresAt) { map.delete(uploadToken); return res.status(410).json({ error: 'upload token expired' }); }

  // Here perform any provider-side verification (e.g., head object size, mimetype) if possible.
  map.delete(uploadToken);
  res.json({ ok: true, path: objectPath });
});

app.listen(PORT, () => console.log(`Server skeleton listening on ${PORT}`));

module.exports = app;
