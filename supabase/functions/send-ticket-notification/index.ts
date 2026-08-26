const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret'
};

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    PENDING: 'Menunggu peninjauan',
    IN_REVIEW: 'Sedang ditinjau',
    AUDIENSI: 'Dalam proses audiensi',
    RESOLVED: 'Sudah ditangani',
    REJECTED: 'Tidak dapat dilanjutkan'
  };
  return labels[status] || status;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: corsHeaders });
  }

  const webhookSecret = Deno.env.get('WEBHOOK_SECRET');
  // Timing-safe comparison to prevent timing attacks
  if (!webhookSecret) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders });
  }
  const headerSecret = request.headers.get('x-webhook-secret') || '';
  const encoder = new TextEncoder();
  const a = encoder.encode(webhookSecret);
  const b = encoder.encode(headerSecret);
  if (a.byteLength !== b.byteLength) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders });
  }
  const aKey = await crypto.subtle.importKey('raw', a, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const aSig = await crypto.subtle.sign('HMAC', aKey, encoder.encode('verify'));
  const bKey = await crypto.subtle.importKey('raw', b, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bSig = await crypto.subtle.sign('HMAC', bKey, encoder.encode('verify'));
  const aArr = new Uint8Array(aSig);
  const bArr = new Uint8Array(bSig);
  let diff = 0;
  for (let i = 0; i < aArr.length; i++) diff |= aArr[i] ^ bArr[i];
  if (diff !== 0) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders });
  }

  try {
    const payload = await request.json();
    const record = payload.record;
    const oldRecord = payload.old_record;

    if (!record || !record.ticket_code || !record.full_name || !record.status) {
      return new Response(JSON.stringify({ skipped: true, reason: 'missing required fields' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    if (!record?.email || !/^[0-9]+@mahasiswa\.upnvj\.ac\.id$/.test(record.email)) {
      return new Response(JSON.stringify({ skipped: true, reason: 'invalid recipient' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const isInsert = payload.type === 'INSERT';
    const isRelevantUpdate = payload.type === 'UPDATE'
      && (record.status !== oldRecord?.status || record.admin_notes !== oldRecord?.admin_notes);

    if (!isInsert && !isRelevantUpdate) {
      return new Response(JSON.stringify({ skipped: true, reason: 'irrelevant update' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const trackingUrl = Deno.env.get('PUBLIC_TRACKING_URL') || 'https://kemahasiswaanbemupnvj.vercel.app/#hotline';
    const subject = isInsert
      ? `[911Adkes] Laporan ${record.ticket_code} berhasil diterima`
      : `[911Adkes] Pembaruan tiket ${record.ticket_code}: ${statusLabel(record.status)}`;
    const note = record.admin_notes
      ? `<p><strong>Catatan admin:</strong><br>${escapeHtml(record.admin_notes)}</p>`
      : '';
    const html = `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#15372d;max-width:600px">
        <h2 style="color:#047857">Kemahasiswaan BEM UPNVJ</h2>
        <p>Halo, ${escapeHtml(record.full_name)}.</p>
        <p>${isInsert ? 'Laporan kamu sudah diterima dan akan ditinjau oleh tim.' : 'Ada pembaruan pada laporan kamu.'}</p>
        <p><strong>Kode tiket:</strong> ${escapeHtml(record.ticket_code)}<br>
        <strong>Status:</strong> ${escapeHtml(statusLabel(record.status))}</p>
        ${note}
        <p><a href="${escapeHtml(trackingUrl)}" style="display:inline-block;background:#047857;color:#fff;padding:12px 18px;text-decoration:none;border-radius:6px">Cek progres laporan</a></p>
        <p style="font-size:12px;color:#64748b">Simpan kode tiket dan PIN verifikasi kamu. Jangan membalas email ini.</p>
      </div>`;

    const brevoApiKey = Deno.env.get('BREVO_API_KEY');
    const senderEmail = Deno.env.get('MAIL_FROM_EMAIL');
    const senderName = Deno.env.get('MAIL_FROM_NAME') || 'Kemahasiswaan UPNVJ';
    if (!brevoApiKey || !senderEmail) {
      console.error('Missing BREVO_API_KEY or MAIL_FROM_EMAIL secret.');
      return new Response(JSON.stringify({ error: 'Email provider is not configured' }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const brevoResponse = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': brevoApiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: record.email, name: String(record.full_name || '').slice(0, 100) }],
        subject,
        htmlContent: html
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!brevoResponse.ok) {
      const detail = await brevoResponse.text();
      console.error('Brevo error:', detail);
      return new Response(JSON.stringify({ error: 'Email provider failed' }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify({ sent: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Notification error:', error);
    return new Response(JSON.stringify({ error: 'Invalid webhook payload' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
