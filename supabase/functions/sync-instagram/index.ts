// Supabase Edge Function — Sync Instagram Feed
// Deploy: supabase functions deploy sync-instagram --no-verify-jwt
// Set secret: supabase secrets set INSTAGRAM_TOKEN=your_long_lived_token
// Cron: Atur di Supabase Dashboard → Database → Triggers

import { serve } from 'https://deno.land/std@0.177.1/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

serve(async (req) => {
  const syncKey = Deno.env.get('SYNC_INSTAGRAM_KEY')
  const requestKey = req.headers.get('x-sync-key')
  if (!syncKey || requestKey !== syncKey) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const igToken = Deno.env.get('INSTAGRAM_TOKEN')
  const supabase = createClient(supabaseUrl, supabaseKey)

  if (!igToken) return new Response(JSON.stringify({ error: 'INSTAGRAM_TOKEN not set' }), { status: 500 })

  try {
    const res = await fetch(
      `https://graph.instagram.com/v21.0/me/media?fields=id,caption,permalink,timestamp,thumbnail_url,media_url&limit=20&access_token=${igToken}`
    )
    if (!res.ok) throw new Error('Instagram API: ' + (await res.text()))
    const { data } = await res.json()
    if (!data || !data.length) return new Response(JSON.stringify({ ok: true, posts: 0 }))

    for (const post of data) {
      const exists = await supabase.from('instagram_feeds').select('id').eq('ig_id', post.id).maybeSingle()
      if (exists.data) continue

      await supabase.from('instagram_feeds').insert({
        ig_id: post.id,
        permalink: post.permalink,
        caption: post.caption || '',
        thumbnail_url: post.thumbnail_url || post.media_url || '',
        created_at_ig: post.timestamp
      })
    }

    return new Response(JSON.stringify({ ok: true, posts: data.length }))
  } catch (err) {
    console.error(err)
    return new Response(JSON.stringify({ error: err.message }), { status: 500 })
  }
})
