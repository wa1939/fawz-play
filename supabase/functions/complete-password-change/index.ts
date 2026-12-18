import { createClient } from 'npm:@supabase/supabase-js@2.110.8'
import {
  completionCandidateKey,
  constantTimeTextEqual,
  deriveTemporaryPassword,
} from '../_shared/temporary-password.ts'
import {
  assessPasswordCompletion,
  authErrorCodeFromPayload,
} from './logic.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

type RequirementRow = {
  cycle_id: string
  key_version: string
  status: 'ready' | 'completing'
}

type CompletionReceiptRow = {
  cycle_id: string
  key_version: string
  completion_key: string
}

async function responseErrorCode(response: Response): Promise<string | null> {
  try {
    const payload = await response.json()
    return authErrorCodeFromPayload(payload)
  } catch {
    return null
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed', retryable: false }, 405)
  }

  const authorization = request.headers.get('Authorization') ?? ''
  if (!authorization.startsWith('Bearer ')) {
    return json({ error: 'Unauthorized', retryable: false }, 401)
  }
  const token = authorization.slice(7).trim()
  if (!token) return json({ error: 'Unauthorized', retryable: false }, 401)

  const body = await request.json().catch(() => null)
  const password = body && typeof body.password === 'string' ? body.password : ''
  const completionId =
    body && typeof body.completionId === 'string' ? body.completionId : ''
  if (password.length < 6 || password.length > 256) {
    return json({
      error: 'Password does not meet requirements',
      code: 'invalid_password',
      retryable: false,
    }, 400)
  }
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      .test(completionId)
  ) {
    return json({
      error: 'Invalid password completion operation',
      code: 'invalid_completion_id',
      retryable: false,
    }, 400)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceRoleKey = Deno.env.get('EDGE_SERVICE_ROLE_KEY')
    ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const temporaryPasswordKey = Deno.env.get('PASSWORD_TEMP_KEY_V1')
  const passwordTagKey = Deno.env.get('PASSWORD_TAG_KEY_V1')
  if (
    !temporaryPasswordKey
    || temporaryPasswordKey.length < 32
    || !passwordTagKey
    || passwordTagKey.length < 32
  ) {
    return json({
      error: 'Password completion service unavailable',
      code: 'password_service_unavailable',
      retryable: true,
    }, 503)
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userResult, error: userError } = await admin.auth.getUser(token)
  const user = userResult.user
  if (userError || !user?.id) {
    return json({ error: 'Unauthorized', retryable: false }, 401)
  }

  const [
    { data: profile, error: profileError },
    { data: openRequirement, error: requirementError },
    { data: completedReceipt, error: receiptError },
  ] =
    await Promise.all([
      admin
        .from('profiles')
        .select('must_change_password')
        .eq('id', user.id)
        .maybeSingle(),
      admin
        .from('password_change_requirements')
        .select('cycle_id, key_version, status')
        .eq('user_id', user.id)
        .in('status', ['ready', 'completing'])
        .maybeSingle(),
      admin
        .from('password_change_requirements')
        .select('cycle_id, key_version, completion_key')
        .eq('user_id', user.id)
        .eq('status', 'completed')
        .eq('completion_id', completionId)
        .maybeSingle(),
    ])
  if (profileError || requirementError || receiptError || !profile) {
    return json({
      error: 'Account completion unavailable',
      code: 'account_completion_unavailable',
      retryable: true,
    }, 500)
  }

  const receipt = completedReceipt as CompletionReceiptRow | null
  if (receipt) {
    if (receipt.key_version !== 'hmac-v1') {
      return json({
        error: 'Password completion service unavailable',
        code: 'password_service_unavailable',
        retryable: true,
      }, 503)
    }
    const replayKey = await completionCandidateKey(
      user.id,
      receipt.cycle_id,
      password,
      passwordTagKey,
    )
    if (!constantTimeTextEqual(replayKey, receipt.completion_key)) {
      return json({
        error: 'Another password operation already completed',
        code: 'password_operation_conflict',
        retryable: false,
      }, 409)
    }
    return json({ success: true })
  }

  const requirement = openRequirement as RequirementRow | null
  if (requirement && requirement.key_version !== 'hmac-v1') {
    return json({
      error: 'Password completion service unavailable',
      code: 'password_service_unavailable',
      retryable: true,
    }, 503)
  }
  const issuedTemporaryPassword = requirement
    ? await deriveTemporaryPassword(
      user.id,
      requirement.cycle_id,
      temporaryPasswordKey,
    )
    : null
  const assessment = await assessPasswordCompletion(
    password,
    profile.must_change_password === true,
    requirement?.cycle_id ?? null,
    issuedTemporaryPassword,
  )
  if (assessment.outcome === 'temporary_password_reused') {
    return json({
      error: 'Choose a password different from the temporary password',
      code: 'temporary_password_reused',
      retryable: false,
    }, 400)
  }
  if (assessment.outcome === 'reissue_required') {
    return json({
      error: 'A temporary password operation must be completed by an administrator',
      code: 'reissue_required',
      retryable: false,
    }, 409)
  }

  const completionKey = assessment.cycleId
    ? await completionCandidateKey(
      user.id,
      assessment.cycleId,
      password,
      passwordTagKey,
    )
    : null
  if (assessment.cycleId) {
    const { data: reserved, error: reservationError } = await admin.rpc(
      'reserve_password_completion',
      {
        p_user_id: user.id,
        p_cycle_id: assessment.cycleId,
        p_completion_id: completionId,
        p_completion_key: completionKey,
      },
    )
    if (reservationError || reserved !== true) {
      return json({
        error: 'Another password operation is already in progress',
        code: 'password_completion_in_progress',
        retryable: false,
      }, 409)
    }
  }

  let authResponse: Response
  try {
    // Use the authenticated user endpoint so the current browser session
    // survives its own password replacement.
    authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'PUT',
      headers: {
        apikey: anonKey,
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ password }),
      signal: AbortSignal.timeout(30_000),
    })
  } catch {
    return json({
      error: 'Password update is still being reconciled',
      code: 'password_update_uncertain',
      retryable: true,
    }, 503)
  }

  if (!authResponse.ok) {
    const code = await responseErrorCode(authResponse)
    if (code !== 'same_password') {
      if (assessment.cycleId) {
        const { data: aborted, error: abortError } = await admin.rpc(
          'abort_password_completion',
          {
            p_user_id: user.id,
            p_cycle_id: assessment.cycleId,
            p_completion_id: completionId,
            p_completion_key: completionKey,
          },
        )
        if (abortError || aborted !== true) {
          return json({
            error: 'Password update is still being reconciled',
            code: 'password_update_uncertain',
            retryable: true,
          }, 503)
        }
      }
      return json({
        error: 'Password could not be updated',
        code: code ?? 'password_update_rejected',
        retryable: false,
      }, 400)
    }
  }

  const { data: finalized, error: finalizationError } = await admin.rpc(
    'finalize_password_change',
    {
      p_user_id: user.id,
      p_cycle_id: assessment.cycleId,
      p_completion_id: assessment.cycleId ? completionId : null,
      p_completion_key: completionKey,
    },
  )
  if (finalizationError || finalized !== true) {
    return json({
      error: 'Account completion could not be finalized',
      code: 'password_finalization_pending',
      retryable: true,
    }, 503)
  }

  return json({ success: true })
})
