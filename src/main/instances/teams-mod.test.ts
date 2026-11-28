import { describe, it, expect, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installTeamsMod, parseRelease, teamsUser, TEAMS_LATEST } from './teams-mod'

const made: string[] = []
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
})
function gameDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'mcsr-teams-'))
  made.push(dir)
  return dir
}

const jar = Buffer.from('teams-jar-bytes')
const release = {
  version: '0.9.6',
  sha256: createHash('sha256').update(jar).digest('hex'),
  size: jar.length,
  url: 'https://api.mcsrteams.com/mod/download/mcsrteams-0.9.6.jar'
}

function fakeFetch(body: Buffer, calls: string[], meta = release): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input)
    calls.push(url)
    if (url === TEAMS_LATEST) return new Response(JSON.stringify(meta))
    return new Response(new Uint8Array(body))
  }) as typeof fetch
}

describe('parseRelease', () => {
  it('rejects downloads from anywhere but a trusted host', () => {
    expect(() => parseRelease({ ...release, url: 'https://evil.example/x.jar' })).toThrow(/untrusted/i)
  })

  it('rejects a release without a proper checksum', () => {
    expect(() => parseRelease({ ...release, sha256: 'abc' })).toThrow()
  })
})

describe('installTeamsMod', () => {
  it('installs the jar and removes older versions', async () => {
    const dir = gameDir()
    mkdirSync(join(dir, 'mods'))
    writeFileSync(join(dir, 'mods', 'mcsrteams-0.9.5.jar'), 'old')
    writeFileSync(join(dir, 'mods', 'sodium.jar'), 'keep')
    const calls: string[] = []
    const result = await installTeamsMod(dir, fakeFetch(jar, calls))
    expect(result).toEqual({ version: '0.9.6', updated: true })
    expect(readdirSync(join(dir, 'mods')).sort()).toEqual(['mcsrteams-0.9.6.jar', 'sodium.jar'])
  })

  it('skips the download when the current jar is already there', async () => {
    const dir = gameDir()
    mkdirSync(join(dir, 'mods'))
    writeFileSync(join(dir, 'mods', 'mcsrteams-0.9.6.jar'), jar)
    const calls: string[] = []
    const result = await installTeamsMod(dir, fakeFetch(jar, calls))
    expect(result.updated).toBe(false)
    expect(calls).toEqual([TEAMS_LATEST])
  })

  it('refuses a download that does not match the checksum', async () => {
    const dir = gameDir()
    await expect(installTeamsMod(dir, fakeFetch(Buffer.from('tampered-bytes!'), []))).rejects.toThrow(/checksum/)
    expect(existsSync(join(dir, 'mods', 'mcsrteams-0.9.6.jar'))).toBe(false)
  })
})

describe('teamsUser', () => {
  const reply = (status: number, body: unknown): typeof fetch =>
    (async () => new Response(JSON.stringify(body), { status })) as typeof fetch

  it('reads Elo, rank and record', async () => {
    const user = await teamsUser(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
      reply(200, { status: 'success', data: { eloRate: 1483, eloRank: 1, wins: 35, losses: 4, placement: { played: 5, required: 5, done: true } } })
    )
    expect(user).toEqual({ eloRate: 1483, eloRank: 1, wins: 35, losses: 4, placement: null })
  })

  it('reports placements that are not finished yet', async () => {
    const user = await teamsUser(
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa2',
      reply(200, { status: 'success', data: { eloRate: 1000, eloRank: null, wins: 1, losses: 1, placement: { played: 2, required: 5, done: false } } })
    )
    expect(user?.placement).toEqual({ played: 2, required: 5 })
  })

  it('returns null for someone who has never played', async () => {
    expect(await teamsUser('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa3', reply(400, { status: 'error', data: 'not_found' }))).toBeNull()
  })

  it('rejects anything that is not a uuid', async () => {
    await expect(teamsUser('../admin', reply(200, {}))).rejects.toThrow(/Invalid/)
  })
})
