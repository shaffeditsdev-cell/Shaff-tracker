// Two-step sign-in: a 6-digit code from an authenticator app after the password. Optional, one switch per person.
// Once it is on, the database shows nothing until the code is entered (30_loophole_fixes.sql).
import { useEffect, useState, type FormEvent } from 'react'
import { sb } from '../supa'
import { toast } from './lib'

const verified = async () => {
  const r = await sb.auth.mfa.listFactors()
  if (r.error) throw r.error
  return r.data.totp[0] || null // only finished ones are listed here
}
const enter = async (factorId: string, code: string) => {
  const r = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\D/g, '') })
  if (r.error) throw r.error
}
const wrong = (e: unknown) => (/invalid|expired|code/i.test(String((e as Error)?.message)) ? 'That code did not work. Enter the newest one from your app.' : 'Could not check the code. Check your connection and try again.')

/** True when this person switched two-step on and has not entered the code on this device yet. */
export async function needsCode(): Promise<boolean> {
  const r = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
  if (r.error) throw r.error
  return r.data.nextLevel === 'aal2' && r.data.currentLevel !== 'aal2'
}

function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <label>6-digit code<input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123 456" value={value} onChange={(e) => onChange(e.target.value)} /></label>
}

/** The second step after signing in. */
export function TwoStepGate({ onDone, onOut }: { onDone: () => void; onOut: () => void }) {
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      const f = await verified()
      if (f) await enter(f.id, code)
      onDone()
    } catch (x) { setErr(wrong(x)); setCode('') } finally { setBusy(false) }
  }
  return (
    <main className="ts-page">
      <form className="editor ts-box" onSubmit={submit}>
        <h2>Enter your code</h2>
        <p className="sub">Open your authenticator app and type the code for Shaff Edits.</p>
        <CodeInput value={code} onChange={setCode} />
        <p className="ts-err" role="alert">{err}</p>
        <div className="acts"><button className="btn" disabled={busy || code.replace(/\D/g, '').length !== 6}>{busy ? 'Checking…' : 'Continue'}</button>
          <button type="button" className="btn ghost" onClick={onOut}>Sign out</button></div>
        <p className="sub">Lost your phone? Ask the Founder or the Web Developer to remove two-step from your account in Supabase.</p>
      </form>
    </main>
  )
}

/** Switch two-step on or off (opened from the account menu). */
export function TwoStepSetup({ onClose }: { onClose: () => void }) {
  const [on, setOn] = useState<string | null | undefined>(undefined) // the factor's id, null = off
  const [make, setMake] = useState<{ id: string; qr: string; secret: string; uri: string } | null>(null)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { verified().then((f) => setOn(f?.id || null)).catch(() => setErr('Could not load this. Check your connection and try again.')) }, [])
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f() } catch (e) { setErr(wrong(e)) } finally { setBusy(false) } }

  const start = () => run(async () => {
    // Clear a set-up that was started and never finished, or the name is taken.
    const all = await sb.auth.mfa.listFactors()
    for (const f of all.data?.all || []) if (f.status === 'unverified') await sb.auth.mfa.unenroll({ factorId: f.id })
    const r = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator app', issuer: 'Shaff Edits' })
    if (r.error) { setErr('Two-step sign-in could not start: ' + r.error.message); return }
    setMake({ id: r.data.id, qr: r.data.totp.qr_code, secret: r.data.totp.secret, uri: r.data.totp.uri })
  })
  const finish = (e: FormEvent) => {
    e.preventDefault()
    run(async () => { await enter(make!.id, code); toast('Two-step sign-in is on.'); onClose() })
  }
  const off = () => run(async () => {
    const r = await sb.auth.mfa.unenroll({ factorId: on! })
    if (r.error) throw r.error
    await sb.auth.refreshSession()
    toast('Two-step sign-in is off.'); onClose()
  })
  return (
    <div className="ts-bg" role="dialog" aria-modal="true" aria-label="Two-step sign-in">
      <div className="editor ts-box">
        <h2>Two-step sign-in</h2>
        {on ? <>
          <p className="sub">It is on. After your password you enter a code from your authenticator app.</p>
          <div className="acts"><button className="btn ghost danger" disabled={busy} onClick={off}>Turn off</button><button className="btn" onClick={onClose}>Done</button></div>
        </> : make ? (
          <form onSubmit={finish}>
            <p className="sub">Scan this with an authenticator app (Google Authenticator, or Passwords on iPhone). On this phone, <a href={make.uri}>open it in your app</a> or copy the key.</p>
            <img className="ts-qr" src={make.qr} alt="Code to scan with your authenticator app" />
            <p className="ts-key">{make.secret}</p>
            <CodeInput value={code} onChange={setCode} />
            <div className="acts"><button className="btn" disabled={busy || code.replace(/\D/g, '').length !== 6}>Turn on</button><button type="button" className="btn ghost" onClick={onClose}>Cancel</button></div>
          </form>
        ) : <>
          <p className="sub">Adds a code from your phone after your password, so a stolen password is not enough. Recommended for the Founder and the Web Developer.</p>
          <div className="acts"><button className="btn" disabled={busy || on === undefined} onClick={start}>Set it up</button><button className="btn ghost" onClick={onClose}>Not now</button></div>
        </>}
        <p className="ts-err" role="alert">{err}</p>
      </div>
    </div>
  )
}
