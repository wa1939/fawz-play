import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey)

    const { data: maintenance, error: maintenanceError } = await supabaseAdmin
      .rpc('get_release_maintenance_state')
      .maybeSingle()
    if (maintenanceError) throw new Error('Maintenance state unavailable')
    if (maintenance?.active) {
      return new Response(JSON.stringify({ error: 'FAWZ_RELEASE_MAINTENANCE' }), { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // Verify caller is admin
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    const token = authHeader.replace('Bearer ', '')
    const { data: { user: caller } } = await supabaseAdmin.auth.getUser(token)
    if (!caller) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // Check admin role
    const { data: isAdmin } = await supabaseAdmin.rpc('has_role', { _user_id: caller.id, _role: 'admin' })
    if (!isAdmin) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const { email, fullNameAr, fullNameEn, gender } = await req.json()
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : ''
    if (!normalizedEmail || !['male', 'female'].includes(gender)) {
      return new Response(JSON.stringify({ error: 'FAWZ_GENDER_REQUIRED' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // Preload and lock the source-of-truth row before auth creates a profile.
    const { error: rosterError } = await supabaseAdmin.from('invited_guests').upsert({
      email: normalizedEmail,
      full_name_ar: fullNameAr || null,
      full_name_en: fullNameEn || null,
      gender,
    }, { onConflict: 'email' })
    if (rosterError) throw new Error('Roster provisioning failed')

    // Invite user
    const { data: inviteData, error: inviteError } = await supabaseAdmin.auth.admin.inviteUserByEmail(normalizedEmail, {
      data: { full_name_ar: fullNameAr, full_name_en: fullNameEn },
    })

    if (inviteError) {
      return new Response(JSON.stringify({ error: inviteError.message }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // Update profile with names and invited_at
    if (inviteData.user) {
      await supabaseAdmin.from('profiles').update({
        full_name_ar: fullNameAr || null,
        full_name_en: fullNameEn || null,
        invited_at: new Date().toISOString(),
      }).eq('id', inviteData.user.id)

      // Assign guest role
      await supabaseAdmin.from('user_roles').upsert({
        user_id: inviteData.user.id,
        role: 'guest',
      }, { onConflict: 'user_id,role' })
    }

    return new Response(JSON.stringify({ success: true, userId: inviteData.user?.id }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    console.error('invite-guest failed')
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
