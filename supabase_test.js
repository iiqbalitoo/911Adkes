/*
Node test script using @supabase/supabase-js to run basic flow checks.
Usage (example):
  NODE_ENV=test node supabase_test.js

Environment variables required:
  SUPABASE_URL     - your Supabase URL
  SUPABASE_ANON_KEY - anon/public key (or service key for admin ops)
  TEST_ADMIN_EMAIL - an admin email created in Auth (optional, for signIn)
  TEST_ADMIN_PASSWORD - password for the test admin (optional)
  TEST_TICKET_ID - optional existing ticket id to test admin_update_ticket

This script is a convenience helper. It will not modify your DB unless you call RPCs that change state.
*/

const { createClient } = require('@supabase/supabase-js');

async function run() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    console.error('SUPABASE_URL and SUPABASE_ANON_KEY required in env');
    process.exit(2);
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });

  try {
    console.log('\n1) Checking public connectivity...');
    const { data: tables } = await supabase.from('tickets').select('id').limit(1);
    console.log(' OK: able to query tickets (sample):', tables ? tables.length : 0);
  } catch (err) {
    console.error('Cannot query tickets:', err.message || err);
  }

  if (process.env.TEST_ADMIN_EMAIL && process.env.TEST_ADMIN_PASSWORD) {
    console.log('\n2) Attempting admin sign-in (TEST_ADMIN_EMAIL present)...');
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: process.env.TEST_ADMIN_EMAIL,
        password: process.env.TEST_ADMIN_PASSWORD
      });
      if (error) throw error;
      console.log(' Signed-in, user id:', data.session?.user?.id);

      // Verify admin mapping
      const uid = data.session.user.id;
      const { data: adminCheck, error: aerr } = await supabase.from('admin_users').select('id,role').eq('user_id', uid).maybeSingle();
      if (aerr) throw aerr;
      if (adminCheck) console.log(' Admin mapping found (role):', adminCheck.role);
      else console.warn(' No admin mapping found for this user id.');

    } catch (err) {
      console.error(' Sign-in or admin-check failed:', err.message || err);
    }
  } else {
    console.log('\n2) TEST_ADMIN_EMAIL not set; skipping sign-in tests.');
  }

  console.log('\n3) Dry-check RPC privileges (will attempt a safe read-only call)');
  try {
    // Example: call admin_get_stats RPC if present. Replace with actual safe RPCs your project has.
    if (typeof supabase.rpc === 'function') {
      const { data, error } = await supabase.rpc('public_get_ticket_stats');
      if (error) console.log(' RPC public_get_ticket_stats not available or restricted:', error.message || error);
      else console.log(' RPC public_get_ticket_stats result:', data);
    } else {
      console.log(' supabase.rpc not available in this environment');
    }
  } catch (err) {
    console.error(' RPC check error:', err.message || err);
  }

  console.log('\nAll tests executed (some tests are conditional). Review outputs above.');
}

run().catch(e => { console.error('Fatal:', e); process.exit(1); });
