# Email notifications

The email notification flow uses the student NIM email, a Supabase Edge Function, and Brevo. The browser never receives the Brevo API key.

> **Update (rilis publik):** setelah `migration-rbac-auth-uid.sql`, `migration-fix-critical.sql`,
> dan `migration-fix-security.sql`
> dijalankan, `submit_ticket` berubah: rate limit kini **per-email** (bukan global) dan PIN selalu
> positif. Setelah custom domain aktif, set secret `PUBLIC_TRACKING_URL` ke URL baru.

## 1. Apply the database migration

Run `sql/migration-email-notifications.sql` in the Supabase SQL Editor after `sql/supabase-rls.sql`.
If your project already berjalan di production, jalankan juga `sql/migration-rbac-auth-uid.sql`
untuk memindahkan otorisasi admin ke `auth.uid()`.

The migration adds the `tickets.email` column and replaces `submit_ticket` with the email-aware signature. Until it is applied, the local form will not be able to submit to the production RPC.

## 2. Create Brevo credentials

In Brevo, open **SMTP & API → API Keys**, create a v3 API key, and verify the sender email under **Senders & IP**. A custom domain is recommended for production, but the sender email must at minimum be verified.

- `BREVO_API_KEY`
- `MAIL_FROM_EMAIL`, for example `notifikasi@gmail.com`
- `MAIL_FROM_NAME`, for example `Kemahasiswaan UPNVJ`
- A random `WEBHOOK_SECRET`
- `PUBLIC_TRACKING_URL`, for example `https://kemahasiswaanbemupnvj.vercel.app/#hotline`

Never put the Brevo key in HTML, JavaScript, or Git.

## 3. Deploy the Edge Function

From the repository root with the Supabase CLI linked to the project:

```text
supabase functions deploy send-ticket-notification --no-verify-jwt
supabase secrets set BREVO_API_KEY=... WEBHOOK_SECRET=... MAIL_FROM_EMAIL=notifikasi@gmail.com MAIL_FROM_NAME="Kemahasiswaan UPNVJ" PUBLIC_TRACKING_URL="https://kemahasiswaanbemupnvj.vercel.app/#hotline"
```

The function is at `supabase/functions/send-ticket-notification/index.ts`.

`--no-verify-jwt` is intentional because the function authenticates Supabase Database Webhook requests with `x-webhook-secret`.

## 4. Connect database changes to the function

If **Database Webhooks** is available in your Supabase project, create a webhook for `public.tickets`:

- Events: `INSERT` and `UPDATE`
- URL: `https://gqzhxazflckgjknempdq.supabase.co/functions/v1/send-ticket-notification`
- Header: `x-webhook-secret: <same value as WEBHOOK_SECRET>`

The function sends on every insert and only on updates where `status` or `admin_notes` changed.

If the Database Webhooks menu is unavailable, run `sql/migration-email-webhook-trigger.sql` in the SQL Editor instead. Before running it, replace `GANTI_DENGAN_WEBHOOK_SECRET_YANG_SAMA_DENGAN_EDGE_FUNCTION` with the same `WEBHOOK_SECRET` value used by the function. The migration now fails fast when placeholder secret is not replaced.

## 5. Test

1. Submit a test report with an owned `NIM@mahasiswa.upnvj.ac.id` address.
2. Confirm the received ticket email.
3. Update its status or admin note from the admin dashboard.
4. Confirm the progress email.
5. Test an invalid domain and confirm the form rejects it.
