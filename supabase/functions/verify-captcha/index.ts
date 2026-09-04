// Edge Function: verify-captcha
// Deploy: supabase functions deploy verify-captcha --no-verify-jwt
// Secrets: supabase secrets set TURNSTILE_SECRET=***
//
// Menerima POST { token } -> { ok: true/false }
// Dipanggil dari form index.html SEBELUM submit_ticket RPC.
//
// Catatan: ini gerbang anti-bot sisi klien+edge. Rate limit final
// tetap dipegang database (submit_ticket: 3/30min + 20/hari per email).

const CHALLENGE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

Deno.serve(async (req) => {
  const cors = {
    'Access-Control-Allow-Origin': 'https://kemahasiswaan.tech',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ ok: false, error: 'method_not_allowed' }), {
      status: 405,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const secret = Deno.env.get('TURNSTILE_SECRET');
  if (!secret) {
    return new Response(JSON.stringify({ ok: false, error: 'server_not_configured' }), {
      status: 503,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  let token: string;
  try {
    const body = await req.json();
    token = typeof body?.token === 'string' ? body.token : '';
  } catch {
    token = '';
  }
  if (!token) {
    return new Response(JSON.stringify({ ok: false, error: 'token_missing' }), {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  try {
    const resp = await fetch(CHALLENGE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token }),
    });
    const data = await resp.json();
    return new Response(JSON.stringify({ ok: Boolean(data?.success) }), {
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    // fail-closed: kalau Cloudflare tidak bisa dihubungi, tolak
    console.error('Turnstile verify failed:', err);
    return new Response(JSON.stringify({ ok: false, error: 'verify_failed' }), {
      status: 502,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }
});
