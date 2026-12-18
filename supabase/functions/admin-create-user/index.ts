import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const admin = createClient(supabaseUrl, serviceRoleKey)

    const { data: maintenance, error: maintenanceError } = await admin
      .rpc('get_release_maintenance_state')
      .maybeSingle()
    if (maintenanceError) throw new Error('Maintenance state unavailable')
    if (maintenance?.active) {
      return new Response(JSON.stringify({ error: 'FAWZ_RELEASE_MAINTENANCE' }), { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // Authorization: requires a currently authenticated admin user. The
    // legacy `X-Bootstrap-Key` shared-secret path has been removed to
    // eliminate a standing backdoor for minting admin accounts.
    let authorized = false
    const authHeader = req.headers.get('Authorization') || ''
    const token = authHeader.replace(/^Bearer\s+/i, '')
    if (token) {
      const userClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
        global: { headers: { Authorization: `Bearer ${token}` } },
      })
      const { data: userData } = await userClient.auth.getUser()
      if (userData?.user) {
        const { data: roleRow } = await admin
          .from('user_roles')
          .select('role')
          .eq('user_id', userData.user.id)
          .eq('role', 'admin')
          .maybeSingle()
        if (roleRow) authorized = true
      }
    }

    if (!authorized) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    const { email, password, fullNameAr, fullNameEn, makeAdmin, gender } = await req.json()
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
    if (!normalizedEmail || !['male', 'female'].includes(gender)) {
      return new Response(JSON.stringify({ error: 'FAWZ_GENDER_REQUIRED' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const { error: rosterError } = await admin.from('invited_guests').upsert({
      email: normalizedEmail,
      full_name_ar: fullNameAr || null,
      full_name_en: fullNameEn || null,
      gender,
    }, { onConflict: 'email' })
    if (rosterError) throw new Error('Roster provisioning failed')

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name_ar: fullNameAr, full_name_en: fullNameEn },
    })
    if (createErr) {
      return new Response(JSON.stringify({ error: createErr.message }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const userId = created.user!.id

    await admin.from('profiles').update({
      full_name_ar: fullNameAr || null,
      full_name_en: fullNameEn || null,
      activated_at: new Date().toISOString(),
    }).eq('id', userId)

    await admin.from('user_roles').upsert({ user_id: userId, role: 'guest' }, { onConflict: 'user_id,role' })
    if (makeAdmin) {
      await admin.from('user_roles').upsert({ user_id: userId, role: 'admin' }, { onConflict: 'user_id,role' })
    }

    return new Response(JSON.stringify({ success: true, userId }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }
})
