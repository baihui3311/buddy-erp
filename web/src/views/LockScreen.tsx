import React, { useEffect, useState } from 'react'
import { rememberPasscode, silentUnlock } from '../api'
import { useI18n } from '../i18n'
import { useSession } from '../session'
import { useDisplayTimeZone } from '../tz'

export function LockScreen() {
  const { unlock, settings } = useSession()
  const { t, lang } = useI18n()
  const [passcode, setPasscode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  const tz = useDisplayTimeZone()
  const fmt = new Intl.DateTimeFormat(lang === 'zh-CN' ? 'zh-CN' : 'en-US', { timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })
  const clock = fmt.format(now)
  const date = new Intl.DateTimeFormat(lang === 'zh-CN' ? 'zh-CN' : 'en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)

  async function submit() {
    setBusy(true)
    setError('')
    const ok = await unlock(passcode)
    setBusy(false)
    if (ok) rememberPasscode(passcode || null)
    else setError(t.lock.wrong)
  }

  return (
    <div className="lock">
      <div>
        <div className="clock num">{clock}</div>
        <div className="tz">{date} · {settings.displayTimeZone || tz}（{lang === 'zh-CN' ? '显示时区' : 'display tz'}）</div>
        <div className="row">
          <input
            type="password" value={passcode} placeholder={t.lock.placeholder}
            onChange={e => setPasscode(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') void submit() }}
          />
          <button className="dsh-btn pri" disabled={busy} onClick={() => void submit()}>{t.lock.unlock}</button>
        </div>
        <div className="err">{error}</div>
        <div style={{ fontSize: 12, color: '#6b7280', marginTop: 14 }}>{t.lock.data}</div>
      </div>
    </div>
  )
}

export async function ensureUnlocked(): Promise<boolean> { return silentUnlock() }
