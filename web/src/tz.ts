// 时间呈现层：UTC 时间戳 → 显示时区本地字符串；显示时区可在「设置」修改，改动即时广播到全部界面
import { useSyncExternalStore } from 'react'

type Lang = 'zh-CN' | 'en-US'

let displayTimeZone: string | null = null
let fmtLang: Lang = 'zh-CN'
let version = 0
const listeners = new Set<() => void>()

function emit() {
  version++
  for (const l of Array.from(listeners)) l()
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

export function systemTzId(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return 'UTC' }
}

export function setDisplayTimeZone(id: string | null) {
  if (id === displayTimeZone) return
  displayTimeZone = id
  emit()
}

export function setFmtLang(lang: Lang) {
  if (lang === fmtLang) return
  fmtLang = lang
  emit()
}

export function displayTzId(): string {
  return displayTimeZone || systemTzId()
}

export function isSystemTz(): boolean {
  return !displayTimeZone || displayTimeZone === systemTzId()
}

/// 订阅显示时区变化：任意界面调用即可在切换时区后即时重绘时间列
export function useDisplayTimeZone(): string {
  useSyncExternalStore(subscribe, () => displayTzId() + '|' + fmtLang + '|' + version)
  return displayTzId()
}

function parse(raw: string): Date | null {
  let iso = raw.trim().replace(' ', 'T')
  if (!/[zZ]$|[+-]\d{2}:?\d{2}$/.test(iso)) iso += 'Z'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

function zoneParts(at: Date, tz: string) {
  try {
    const p = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).formatToParts(at)
    const g = (t: string) => Number(p.find(x => x.type === t)?.value ?? '0')
    return { y: g('year'), mo: g('month'), d: g('day'), h: g('hour'), mi: g('minute'), s: g('second') }
  } catch {
    return { y: at.getUTCFullYear(), mo: at.getUTCMonth() + 1, d: at.getUTCDate(), h: at.getUTCHours(), mi: at.getUTCMinutes(), s: at.getUTCSeconds() }
  }
}

export function tzOffsetMinutes(tz = displayTzId(), at = new Date()): number {
  const z = zoneParts(at, tz)
  const asUtc = Date.UTC(z.y, z.mo - 1, z.d, z.h, z.mi, z.s)
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000)
}

export function tzOffsetLabel(tz = displayTzId()): string {
  const total = tzOffsetMinutes(tz)
  const sign = total < 0 ? '-' : '+'
  const abs = Math.abs(total)
  return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

export function fmtDateTime(raw: string | null | undefined, withTz = false): string {
  if (!raw) return '—'
  const tz = displayTzId()
  const d = parse(raw)
  if (!d) return raw
  const z = zoneParts(d, tz)
  const pad = (n: number) => String(n).padStart(2, '0')
  const base = `${z.y}-${pad(z.mo)}-${pad(z.d)} ${pad(z.h)}:${pad(z.mi)}`
  return withTz ? `${base} ${tzOffsetLabel(tz)}` : base
}

export function fmtDateOnly(raw: string | null | undefined): string {
  if (!raw) return '—'
  const d = parse(raw)
  if (!d) return raw
  const z = zoneParts(d, displayTzId())
  return `${z.y}-${String(z.mo).padStart(2, '0')}-${String(z.d).padStart(2, '0')}`
}

/// 显示时区的「今天」，用于新建单据默认业务日期与当前期间
export function todayISO(at = new Date()): string {
  const z = zoneParts(at, displayTzId())
  return `${z.y}-${String(z.mo).padStart(2, '0')}-${String(z.d).padStart(2, '0')}`
}

export function currentPeriod(at = new Date()): string {
  return todayISO(at).slice(0, 7).replace('-', '')
}

export function tzLabel(): string {
  const name = isSystemTz() ? (fmtLang === 'zh-CN' ? '本机时区' : 'System zone') : displayTzId()
  return `${name}（${tzOffsetLabel()}）`
}
