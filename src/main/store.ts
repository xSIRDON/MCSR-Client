import { safeStorage } from 'electron'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { paths } from './paths'
import { DEFAULT_CONFIG, type AppConfig, type AppConfigPatch, type InstanceId } from '../shared/types'
import { ALL_MAP_IDS } from '../shared/maps'
import { encodeSecret, decodeSecret } from './secret-codec'

type RawConfig = {
  ram?: Partial<Record<InstanceId, number>>
  java?: Partial<Record<InstanceId, string | null>>
  maps?: Partial<Record<InstanceId, string[]>>
  ramMb?: number
  seedQueueOverride?: string | null
  pacemanName?: string | null
  ninjabrain?: boolean
  toolscreen?: boolean
  favorites?: unknown[]
  extraOptionsPromptSeen?: boolean
  seedQueueAutoTune?: boolean
  pacemanShowWindow?: boolean
}

function ramValue(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(32768, Math.max(1024, Math.round(v))) : fallback
}

function javaValue(v: unknown): string | null {
  return typeof v === 'string' && v ? v : null
}

function mapsValue(v: unknown, fallback: string[]): string[] {
  return Array.isArray(v) ? v.filter((m): m is string => ALL_MAP_IDS.includes(m)) : [...fallback]
}

function normalizeConfig(raw: RawConfig): AppConfig {
  const legacy = typeof raw.ramMb === 'number' ? raw.ramMb : undefined
  return {
    ram: {
      ranked: ramValue(raw.ram?.ranked ?? legacy, DEFAULT_CONFIG.ram.ranked),
      rsg: ramValue(raw.ram?.rsg ?? legacy, DEFAULT_CONFIG.ram.rsg),
      zsg: ramValue(raw.ram?.zsg ?? legacy, DEFAULT_CONFIG.ram.zsg),
      teams: ramValue(raw.ram?.teams, DEFAULT_CONFIG.ram.teams)
    },
    java: {
      ranked: javaValue(raw.java?.ranked),
      rsg: javaValue(raw.java?.rsg),
      zsg: javaValue(raw.java?.zsg),
      teams: javaValue(raw.java?.teams)
    },
    maps: {
      ranked: mapsValue(raw.maps?.ranked, DEFAULT_CONFIG.maps.ranked),
      rsg: mapsValue(raw.maps?.rsg, DEFAULT_CONFIG.maps.rsg),
      zsg: mapsValue(raw.maps?.zsg, DEFAULT_CONFIG.maps.zsg),
      teams: mapsValue(raw.maps?.teams, DEFAULT_CONFIG.maps.teams)
    },
    seedQueueOverride:
      typeof raw.seedQueueOverride === 'string'
        ? raw.seedQueueOverride
        : DEFAULT_CONFIG.seedQueueOverride,
    pacemanName: typeof raw.pacemanName === 'string' ? raw.pacemanName : DEFAULT_CONFIG.pacemanName,
    ninjabrain: typeof raw.ninjabrain === 'boolean' ? raw.ninjabrain : DEFAULT_CONFIG.ninjabrain,
    toolscreen: typeof raw.toolscreen === 'boolean' ? raw.toolscreen : DEFAULT_CONFIG.toolscreen,
    favorites: Array.isArray(raw.favorites)
      ? raw.favorites.filter((f): f is string => typeof f === 'string')
      : [...DEFAULT_CONFIG.favorites],
    extraOptionsPromptSeen:
      typeof raw.extraOptionsPromptSeen === 'boolean'
        ? raw.extraOptionsPromptSeen
        : DEFAULT_CONFIG.extraOptionsPromptSeen,
    seedQueueAutoTune:
      typeof raw.seedQueueAutoTune === 'boolean' ? raw.seedQueueAutoTune : DEFAULT_CONFIG.seedQueueAutoTune,
    pacemanShowWindow:
      typeof raw.pacemanShowWindow === 'boolean' ? raw.pacemanShowWindow : DEFAULT_CONFIG.pacemanShowWindow
  }
}

function ensureDir(file: string): void {
  mkdirSync(dirname(file), { recursive: true })
}

function readJson<T>(file: string, fallback: T): T {
  try {
    if (!existsSync(file)) return fallback
    return { ...fallback, ...(JSON.parse(readFileSync(file, 'utf8')) as Partial<T>) }
  } catch {
    return fallback
  }
}

function writeJson(file: string, value: unknown): void {
  ensureDir(file)
  writeFileSync(file, JSON.stringify(value, null, 2), 'utf8')
}

let config: AppConfig | null = null

export const store = {
  getConfig(): AppConfig {
    if (!config) config = normalizeConfig(readJson<RawConfig>(paths.configFile(), {}))
    return config
  },
  setConfig(patch: AppConfigPatch): AppConfig {
    const current = this.getConfig()
    config = normalizeConfig({ ...current, ...patch,
      ram: { ...current.ram, ...patch.ram },
      java: { ...current.java, ...patch.java },
      maps: { ...current.maps, ...patch.maps }
    })
    writeJson(paths.configFile(), config)
    return config
  },

  secret: {
    set(key: string, value: string): void {
      const all = readJson<Record<string, string>>(paths.secretsFile(), {})
      all[key] = encodeSecret(value, safeStorage)
      writeJson(paths.secretsFile(), all)
    },
    get(key: string): string | null {
      const all = readJson<Record<string, string>>(paths.secretsFile(), {})
      const raw = all[key]
      if (!raw) return null
      return decodeSecret(raw, safeStorage)
    },
    delete(key: string): void {
      const all = readJson<Record<string, string>>(paths.secretsFile(), {})
      delete all[key]
      writeJson(paths.secretsFile(), all)
    }
  }
}
