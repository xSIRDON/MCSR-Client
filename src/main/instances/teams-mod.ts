import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { assertTrustedDownloadUrl, writeAtomic } from './mrpack'
import { logFailure } from '../log'

export const TEAMS_LATEST = 'https://api.mcsrteams.com/mod/latest'

export interface TeamsRelease {
  version: string
  sha256: string
  size: number
  url: string
}

type Fetch = typeof fetch

export function parseRelease(raw: unknown): TeamsRelease {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const version = typeof r.version === 'string' ? r.version : ''
  const sha256 = typeof r.sha256 === 'string' ? r.sha256.toLowerCase() : ''
  const size = typeof r.size === 'number' ? r.size : -1
  const url = typeof r.url === 'string' ? r.url : ''
  if (!/^[\w.+-]+$/.test(version) || !/^[0-9a-f]{64}$/.test(sha256) || size <= 0 || !url) {
    throw new Error('MCSR Teams sent an unexpected release description.')
  }
  assertTrustedDownloadUrl(url)
  return { version, sha256, size, url }
}

const jarName = (version: string): string => `mcsrteams-${version}.jar`

function matches(file: string, release: TeamsRelease): boolean {
  if (!existsSync(file)) return false
  const buf = readFileSync(file)
  return buf.length === release.size && createHash('sha256').update(buf).digest('hex') === release.sha256
}

export async function installTeamsMod(gameDir: string, fetchImpl: Fetch = fetch): Promise<{ version: string; updated: boolean }> {
  const res = await fetchImpl(TEAMS_LATEST, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`MCSR Teams release check failed (${res.status})`)
  const release = parseRelease(await res.json())
  const modsDir = join(gameDir, 'mods')
  mkdirSync(modsDir, { recursive: true })
  const dest = join(modsDir, basename(jarName(release.version)))

  let updated = false
  if (!matches(dest, release)) {
    const dl = await fetchImpl(release.url, { redirect: 'follow', signal: AbortSignal.timeout(300_000) })
    if (!dl.ok) throw new Error(`MCSR Teams download failed (${dl.status})`)
    if (dl.url) assertTrustedDownloadUrl(dl.url)
    const buf = Buffer.from(await dl.arrayBuffer())
    if (buf.length !== release.size || createHash('sha256').update(buf).digest('hex') !== release.sha256) {
      throw new Error('The MCSR Teams download did not match its checksum.')
    }
    writeAtomic(dest, buf)
    updated = true
  }

  for (const f of readdirSync(modsDir)) {
    const lower = f.toLowerCase()
    if (f !== basename(dest) && lower.startsWith('mcsrteams') && /\.jar(\.disabled)?$/.test(lower)) {
      try {
        rmSync(join(modsDir, f), { force: true })
      } catch (e) {
        logFailure(`Could not remove old MCSR Teams jar ${f}`, e)
      }
    }
  }
  return { version: release.version, updated }
}

export interface TeamsUser {
  eloRate: number | null
  eloRank: number | null
  wins: number
  losses: number
  placement: { played: number; required: number } | null
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const userCache = new Map<string, { at: number; user: TeamsUser | null }>()

export async function teamsUser(rawUuid: unknown, fetchImpl: Fetch = fetch): Promise<TeamsUser | null> {
  const uuid = typeof rawUuid === 'string' ? rawUuid.replace(/-/g, '').toLowerCase() : ''
  if (!/^[0-9a-f]{32}$/.test(uuid)) throw new Error('Invalid player id.')
  const hit = userCache.get(uuid)
  if (hit && Date.now() - hit.at < 60_000) return hit.user
  const res = await fetchImpl(`https://api.mcsrteams.com/users/${uuid}`, { signal: AbortSignal.timeout(10_000) })
  const body = (await res.json().catch(() => null)) as { status?: string; data?: unknown } | null
  let user: TeamsUser | null = null
  if (res.ok && body?.status === 'success' && body.data && typeof body.data === 'object') {
    const d = body.data as Record<string, unknown>
    const p = (d.placement && typeof d.placement === 'object' ? d.placement : {}) as Record<string, unknown>
    const placement = p.done === false ? { played: num(p.played) ?? 0, required: num(p.required) ?? 0 } : null
    user = { eloRate: num(d.eloRate), eloRank: num(d.eloRank), wins: num(d.wins) ?? 0, losses: num(d.losses) ?? 0, placement }
  } else if (body?.data !== 'not_found') {
    throw new Error(`MCSR Teams lookup failed (${res.status})`)
  }
  userCache.set(uuid, { at: Date.now(), user })
  return user
}
