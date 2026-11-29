'use client'
import { KeyboardEvent, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { actions } from '../lib/store'
import loginImg from '../assets/login.jpg'

/** Login page: login name + password, checked by POST /auth/login on the backend. Accounts are created by the Admin, so there is no sign up. */
export function Auth({ as }: { as?: string }) {
  const router = useRouter()
  const [f, setF] = useState({ u: '', p: '' })
  const [show, setShow] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const submit = async () => {
    if (busy) return
    setBusy(true); setErr('')
    const res = await actions.signIn(f.u, f.p)
    setBusy(false)
    if (res.error) setErr(res.error)
    else router.push('/app/' + res.to)
  }
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); submit() } }
  return (
    <div className="login split" id="main">
      <div className="sp-img" role="img" style={{ backgroundImage: `url(${loginImg.src})`, backgroundPosition: '62% center' }}
        aria-label="The SmartPort terminal gate at night with a truck entering">
        <Link className="logo" href="/app/">SmartPort<i>.</i></Link>
        <div className="sp-photo" />
        <div className="sp-cap">
          <h3>Every move, <em>connected</em>.</h3>
          <p>Sign in to follow every container from gate-in to gate-out.</p>
        </div>
      </div>
      <div className="sp-form">
        <Link className="sp-back" href="/app/">&larr; Back to home</Link>
        <div className="auth">
          {as && <p className="as-badge">Signing in to <b>{as}</b></p>}
          <h2>Welcome <em>back</em></h2>
          <p className="sub">Sign in to your SmartPort terminal.</p>
          <form id="af" noValidate onKeyDown={onKey} onSubmit={(e) => e.preventDefault()}>
            <div className="f"><label htmlFor="em">Login name</label><input id="em" autoComplete="username" placeholder="e.g. gate_bilal" value={f.u} onChange={set('u')} /></div>
            <div className="f">
              <label htmlFor="pw">Password</label>
              <div className="pwr">
                <input id="pw" type={show ? 'text' : 'password'} autoComplete="current-password" value={f.p} onChange={set('p')} />
                <button type="button" className="btn" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
              </div>
            </div>
            <p id="er" className="er" role="alert">{err}</p>
            <button type="button" className="btn p" style={{ width: '100%', justifyContent: 'center' }} onClick={submit} disabled={busy}>{busy ? 'Please wait...' : 'Sign in'}</button>
          </form>
          <p className="sub" style={{ marginTop: 14 }}>Accounts are created by the Admin.</p>
        </div>
      </div>
    </div>
  )
}
