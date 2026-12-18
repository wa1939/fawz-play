import {
  corsHeaders,
  json,
  makeAdminClient,
  requireAdmin,
} from '../_shared/admin-auth.ts'
import { createClient } from 'npm:@supabase/supabase-js@2.110.8'
import { deriveTemporaryPassword } from '../_shared/temporary-password.ts'
import {
  setTemporaryPassword,
  type TemporaryPasswordPort,
} from './logic.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const admin = await requireAdmin(req)
  if (!admin) return json({ error: 'Forbidden' }, 403)
  const body = await req.json().catch(() => ({}))
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (!email) return json({ error: 'Email required' }, 400)

  const client = makeAdminClient()
  const temporaryPasswordKey = Deno.env.get('PASSWORD_TEMP_KEY_V1')
  if (!temporaryPasswordKey || temporaryPasswordKey.length < 32) {
    return json({ error: 'Temporary password service unavailable' }, 503)
  }
  const authClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('EDGE_SERVICE_ROLE_KEY')
      ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) =>
          fetch(input, { ...init, signal: AbortSignal.timeout(30_000) }),
      },
    },
  )
  const port: TemporaryPasswordPort = {
    async findProfile(normalizedEmail) {
      const { data, error } = await client
        .from('profiles')
        .select('id')
        .eq('email', normalizedEmail)
        .maybeSingle()
      if (error) throw new Error('profile lookup failed')
      return data ? { id: data.id } : null
    },
    async acquirePasswordChange(
      profileId,
      requestedCycleId,
      requestedAttemptId,
    ) {
      const { data, error } = await client.rpc(
        'begin_temporary_password_change',
        {
          p_user_id: profileId,
          p_requested_cycle_id: requestedCycleId,
          p_requested_attempt_id: requestedAttemptId,
        },
      )
      const acquired = data as {
        cycle_id?: unknown
        status?: unknown
        auth_attempt_id?: unknown
        may_attempt?: unknown
      } | null
      const state =
        acquired?.status === 'updating' || acquired?.status === 'ready'
          ? acquired.status
          : undefined
      return {
        ok: !error && typeof acquired?.cycle_id === 'string' && Boolean(state),
        cycleId:
          typeof acquired?.cycle_id === 'string'
            ? acquired.cycle_id
            : undefined,
        state,
        attemptId:
          typeof acquired?.auth_attempt_id === 'string'
            ? acquired.auth_attempt_id
            : undefined,
        mayAttempt: acquired?.may_attempt === true,
      }
    },
    derivePassword(profileId, cycleId) {
      return deriveTemporaryPassword(profileId, cycleId, temporaryPasswordKey)
    },
    async updatePassword(profileId, password) {
      const { error } = await (authClient.auth.admin as any).updateUserById(
        profileId,
        { password, email_confirm: true },
      )
      return {
        ok: !error,
        samePassword: error?.code === 'same_password',
      }
    },
    async activatePasswordChange(profileId, cycleId, attemptId) {
      const { data, error } = await client.rpc(
        'activate_temporary_password_change',
        {
          p_user_id: profileId,
          p_cycle_id: cycleId,
          p_attempt_id: attemptId,
        },
      )
      return { ok: !error, affected: data === true ? 1 : 0 }
    },
    async confirmPasswordReady(profileId, cycleId) {
      const { data, error } = await client.rpc(
        'confirm_temporary_password_ready',
        {
          p_user_id: profileId,
          p_cycle_id: cycleId,
        },
      )
      return !error && data === true
    },
  }

  const result = await setTemporaryPassword(
    port,
    email,
    crypto.randomUUID(),
    crypto.randomUUID(),
  )
  if (result.outcome === 'updated') {
    return json({ success: true, tempPassword: result.tempPassword })
  }
  if (result.outcome === 'not_found') return json({ error: 'User not found' }, 404)
  if (result.outcome === 'prepare_failed') {
    return json({ error: 'A password operation is already in progress' }, 409)
  }
  return json({ error: 'Temporary password could not be set' }, 500)
})
