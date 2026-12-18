import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8')
const config = readFileSync(new URL('../../config.toml', import.meta.url), 'utf8')

describe('send-tournament-announcements: wiring', () => {
  it('compiles as one well-formed handler (single Deno.serve, single URL read, intact types)', () => {
    const out = ts.transpileModule(source, {
      fileName: 'index.ts',
      reportDiagnostics: true,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    })
    const errors = (out.diagnostics ?? [])
      .filter((d) => d.category === ts.DiagnosticCategory.Error)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
    expect(errors).toEqual([])
    expect(out.outputText).toContain('Deno.serve(')
    expect(source.match(/Deno\.serve\(/g)).toHaveLength(1)
    expect(source.match(/Deno\.env\.get\('SUPABASE_URL'\)/g)).toHaveLength(1)
    expect(source.match(/templateData: Record<string, unknown>/g)).toHaveLength(1)
  })

  it('retains gateway JWT verification', () => {
    const section = config.split('[functions.send-tournament-announcements]')[1] ?? ''
    expect(section.split('\n[')[0]).toMatch(/^\s*verify_jwt\s*=\s*true\s*$/m)
  })

  it('gates on the service-role bearer before reading the body or doing privileged work', () => {
    const preflight = source.indexOf("req.method === 'OPTIONS'")
    const gate = source.indexOf('gateRequest(')
    const bodyRead = source.indexOf('req.json()')
    const client = source.indexOf('createClient(')
    expect(preflight).toBeGreaterThan(-1)
    expect(gate).toBeGreaterThan(preflight)
    expect(bodyRead).toBeGreaterThan(gate)
    expect(client).toBeGreaterThan(gate)
    expect(source).toMatch(/if \(gate !== 'allowed'\)/)
    expect(source).toMatch(/status: 405/)
    expect(source).toMatch(/status: 401/)
  })

  it('never echoes the credential into a log line or a response body', () => {
    expect(source).not.toMatch(/console\.\w+\([^)]*authorization/)
    expect(source).not.toMatch(/error:\s*[^}]*authorization/)
    expect(source).not.toMatch(/JSON\.stringify\([^)]*SUPABASE_SERVICE_ROLE_KEY/)
  })
})
