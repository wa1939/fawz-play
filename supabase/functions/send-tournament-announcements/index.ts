import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { EmailSendError } from '../_shared/email/transport.ts'
import { SITE_URL } from '../_shared/email/config.ts'
import { sendTemplateEmail } from '../_shared/transactional-email-templates/send-email.ts'
import { gateRequest } from './authorize.ts'

// Scheduled announcement dispatcher.
// Each recipient gets a personalised, event-triggered email about their own
// registrations and their own team status. One send per recipient, with an
// idempotency key per run so re-invocation never duplicates a send.

const RUN_TAG = 'draw-2026-09-13-r2'
const FOOTBALL_SPORT = 'كرة القدم'

const FIXED_DATES: Record<string, string> = {}

function arDate(iso: string | null): string | undefined {
  if (!iso) return undefined
  if (FIXED_DATES[iso]) return FIXED_DATES[iso]
  const d = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return undefined
  return new Intl.DateTimeFormat('ar', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(d)
}

interface SendJob {
  templateName: string
  recipientEmail: string
  idempotencyKey: string
  templateData: Record<string, unknown>
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })
  // Gate before any body read or privileged work: only this server's own service-role bearer may run the job.
  const gate = gateRequest({ method: req.method, authorization: req.headers.get('authorization') }, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))
  if (gate === 'method_not_allowed') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', Allow: 'POST, OPTIONS' },
    })
  }
  if (gate !== 'allowed') {
    // Deliberately silent: no detail about the credential in the response or the logs.
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'WWW-Authenticate': 'Bearer' },
    })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: 'Server configuration error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  let dryRun = false
  let only: string[] | null = null
  let testTo: string | null = null
  let offset = 0
  let limit = 0
  try {
    const body = await req.json()
    dryRun = body?.dry_run === true
    if (Array.isArray(body?.only)) only = body.only.map(String)
    if (typeof body?.test_to === 'string' && body.test_to.includes('@')) {
      testTo = body.test_to.trim().toLowerCase()
    }
    if (Number.isInteger(body?.offset) && body.offset > 0) offset = body.offset
    if (Number.isInteger(body?.limit) && body.limit > 0) limit = body.limit
  } catch {
    // no body — send everything
  }

  const supabase = createClient(supabaseUrl, serviceKey)

  const [tournamentsRes, teamsRes, participantsRes, profilesRes] = await Promise.all([
    supabase.from('tournaments').select('id, name_ar, starts_on, squad_min, sport_id, sports(name_ar)'),
    supabase.from('tournament_teams').select('id, tournament_id, name, captain_user_id, owner_user_id'),
    supabase.from('tournament_participants').select('tournament_id, user_id, team_id').limit(5000),
    supabase.from('profiles').select('id, email, full_name_ar, full_name_en').limit(5000),
  ])

  const failed = [tournamentsRes, teamsRes, participantsRes, profilesRes].find((r) => r.error)
  if (failed?.error) {
    console.error('Data load failed', failed.error.message)
    return new Response(JSON.stringify({ error: 'Failed to load recipients' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const tournaments = tournamentsRes.data ?? []
  const teams = teamsRes.data ?? []
  const participants = participantsRes.data ?? []
  const profiles = profilesRes.data ?? []

  const tournamentById = new Map(tournaments.map((t: any) => [t.id, t]))
  const profileById = new Map(profiles.map((p: any) => [p.id, p]))
  const displayName = (id: string) => {
    const p: any = profileById.get(id)
    return (p?.full_name_ar || p?.full_name_en || '').trim() || undefined
  }

  const teamCounts = new Map<string, number>()
  for (const p of participants as any[]) {
    if (p.team_id) teamCounts.set(p.team_id, (teamCounts.get(p.team_id) ?? 0) + 1)
  }

  const jobs: SendJob[] = []

  // 1) Draw published — every registered player, listing their own tournaments.
  const byUser = new Map<string, Set<string>>()
  for (const p of participants as any[]) {
    if (!byUser.has(p.user_id)) byUser.set(p.user_id, new Set())
    byUser.get(p.user_id)!.add(p.tournament_id)
  }
  for (const [userId, tournamentIds] of byUser) {
    const profile: any = profileById.get(userId)
    if (!profile?.email) continue
    const list = [...tournamentIds]
      .map((tid) => tournamentById.get(tid))
      .filter(Boolean)
      .map((t: any) => ({ name: t.name_ar, starts_on: arDate(t.starts_on) }))
    jobs.push({
      templateName: 'draw-published',
      recipientEmail: profile.email,
      idempotencyKey: `draw-published-${RUN_TAG}-${userId}`,
      templateData: { name: displayName(userId), tournaments: list },
    })
  }

  // 2) Football team owners with an incomplete squad.
  const footballCaptains = new Set<string>()
  for (const team of teams as any[]) {
    const tournament: any = tournamentById.get(team.tournament_id)
    if (!tournament || tournament.sports?.name_ar !== FOOTBALL_SPORT) continue
    const required = tournament.squad_min ?? 0
    const current = teamCounts.get(team.id) ?? 0
    if (required <= 1 || current >= required) continue
    const ownerId = team.captain_user_id || team.owner_user_id
    if (!ownerId) continue
    footballCaptains.add(`${ownerId}:${team.id}`)
    const profile: any = profileById.get(ownerId)
    if (!profile?.email) continue
    jobs.push({
      templateName: 'complete-football-squad',
      recipientEmail: profile.email,
      idempotencyKey: `complete-football-squad-${RUN_TAG}-${team.id}`,
      templateData: {
        name: displayName(ownerId),
        team_name: team.name,
        current,
        required,
        tournament_url: `${SITE_URL ?? ''}/tournaments/${team.tournament_id}`,
      },
    })
  }

  // 3) Anyone on an incomplete team in any tournament — withdrawal warning.
  const warnings = new Map<string, Array<Record<string, unknown>>>()
  const teamById = new Map(teams.map((t: any) => [t.id, t]))
  for (const p of participants as any[]) {
    if (!p.team_id) continue
    const team: any = teamById.get(p.team_id)
    const tournament: any = tournamentById.get(p.tournament_id)
    if (!team || !tournament) continue
    const required = tournament.squad_min ?? 0
    const current = teamCounts.get(team.id) ?? 0
    if (required <= 1 || current >= required) continue
    if (footballCaptains.has(`${p.user_id}:${team.id}`)) continue // already covered by email 2
    if (!warnings.has(p.user_id)) warnings.set(p.user_id, [])
    warnings.get(p.user_id)!.push({
      team_name: team.name,
      tournament: tournament.name_ar,
      current,
      required,
    })
  }
  for (const [userId, list] of warnings) {
    const profile: any = profileById.get(userId)
    if (!profile?.email) continue
    jobs.push({
      templateName: 'complete-team-roster',
      recipientEmail: profile.email,
      idempotencyKey: `complete-team-roster-${RUN_TAG}-${userId}`,
      templateData: { name: displayName(userId), teams: list },
    })
  }

  let selected = only ? jobs.filter((j) => only!.includes(j.templateName)) : jobs
  if (testTo) {
    // Verification mode: reroute every selected job to the test recipient and
    // suffix the idempotency key so test sends never consume real-send keys.
    selected = selected
      .filter((j) => j.recipientEmail.toLowerCase() === testTo || selected.length === 0)
      .map((j) => ({
        ...j,
        recipientEmail: testTo!,
        idempotencyKey: `${j.idempotencyKey}-test-${testTo}`,
      }))
    if (selected.length === 0) {
      // Recipient has no jobs of their own; take one job per template as a sample.
      const seen = new Set<string>()
      selected = jobs
        .filter((j) => (only ? only!.includes(j.templateName) : true))
        .filter((j) => (seen.has(j.templateName) ? false : (seen.add(j.templateName), true)))
        .map((j) => ({
          ...j,
          recipientEmail: testTo!,
          idempotencyKey: `${j.idempotencyKey}-test-${testTo}`,
        }))
    }
  }
  // Resume support: skip jobs already sent or suppressed in a previous run of
  // this RUN_TAG, so repeated invocations (cron ticks, manual retries) always
  // continue where the last one stopped. Failed jobs are retried.
  const { data: loggedRows } = await supabase
    .from('email_send_log')
    .select('message_id')
    .in('status', ['sent', 'suppressed'])
    .ilike('message_id', `%${RUN_TAG}%`)
    .limit(5000)
  const done = new Set((loggedRows ?? []).map((r: any) => r.message_id as string))
  const remaining = selected.filter((j) => !done.has(j.idempotencyKey))

  // Batching: long runs exceed the 150s request limit, so callers page
  // through the job list with offset/limit. Idempotency keys are stable, so
  // re-invocation never duplicates a send.
  const totalJobs = remaining.length
  const windowed = limit > 0 ? remaining.slice(offset, offset + limit) : remaining

  const summary = windowed.reduce<Record<string, number>>((acc, j) => {
    acc[j.templateName] = (acc[j.templateName] ?? 0) + 1
    return acc
  }, {})

  if (dryRun) {
    return new Response(JSON.stringify({ success: true, dry_run: true, summary }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const logSend = async (
    job: SendJob,
    status: 'sent' | 'suppressed' | 'failed',
    errorMessage?: string,
  ) => {
    const { error } = await supabase.from('email_send_log').insert({
      message_id: job.idempotencyKey,
      template_name: job.templateName,
      recipient_email: job.recipientEmail,
      status,
      error_message: errorMessage ?? null,
    })
    if (error) {
      console.error('Failed to write email_send_log', { code: error.code, message: error.message })
    }
  }

  const deliver = async (job: SendJob, allowRetry = true): Promise<boolean> => {
    try {
      const result = await sendTemplateEmail(job.templateName, job.recipientEmail, {
        templateData: job.templateData,
        idempotencyKey: job.idempotencyKey,
      })
      if (result.sent) {
        await logSend(job, 'sent')
        return true
      }
      await logSend(job, 'suppressed', 'Recipient is suppressed')
      return true
    } catch (error) {
      const apiError = error instanceof EmailSendError ? error : null
      if (allowRetry && apiError?.code === 'rate_limited') {
        const retryAfterSeconds = Number((apiError as unknown as { retryAfterSeconds?: number }).retryAfterSeconds) || 5
        if (retryAfterSeconds <= 45) {
          await new Promise((resolve) => setTimeout(resolve, retryAfterSeconds * 1_000))
          return deliver(job, false)
        }
        // Long cooldowns outlive this request; fail fast so the next cron
        // tick retries after the allowance resets.
      }
      const message = apiError?.code ?? String(error)
      console.error('Send failed', job.templateName, message)
      await logSend(job, 'failed', message)
      return false
    }
  }

  let queued = 0
  let errors = 0
  const chunkSize = 8
  for (let i = 0; i < windowed.length; i += chunkSize) {
    const chunk = windowed.slice(i, i + chunkSize)
    const results = await Promise.all(chunk.map((job) => deliver(job)))
    queued += results.filter(Boolean).length
    errors += results.filter((ok) => !ok).length
  }

  const nextOffset = limit > 0 && offset + limit < totalJobs ? offset + limit : null

  console.log('Announcement run complete', { summary, queued, errors, totalJobs, nextOffset })

  return new Response(
    JSON.stringify({ success: true, summary, queued, errors, total_jobs: totalJobs, next_offset: nextOffset }),
    {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    },
  )
})
