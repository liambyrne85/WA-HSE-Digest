import { inFrame } from '../components/safety/SafetyShell';
import { KeyRound, Mail, RotateCcw, UserPlus } from 'lucide-react';
import { AppLockup, ContactLine, LEGAL_LINE } from '../components/layout/BrandMark';
import { useState } from 'react';
import { Badge, Button, Field, Input } from '../components/ui';
import { api } from '../lib/api';
import { ROLE_COLOR, ROLE_LABEL } from '../lib/labels';
import { errMsg } from '../lib/useAsync';

/** The BCS GRIT values, word for word from the brand kit. */
const GRIT = [['G', 'et it done right'], ['R', 'espect the risk'], ['I', 'ntegrity in action'], ['T', 'ake care']] as const;

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [framed] = useState(inFrame);
  const [mode, setMode] = useState<'password' | 'magic' | 'reset' | 'signup'>('password');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const demo = api.mode === 'demo';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === 'password') await api.signInWithPassword(email, password);
      if (mode === 'magic') {
        await api.signInWithMagicLink(email);
        setInfo('Check your email for a sign-in link.');
      }
      if (mode === 'signup') {
        if (password.length < 8) throw new Error('Use a password of at least 8 characters.');
        const { needsConfirmation } = await api.signUp(email, password, fullName.trim());
        if (needsConfirmation) setInfo('Check your email and click the confirmation link to finish creating your account.');
      }
      if (mode === 'reset') {
        await api.sendPasswordReset(email);
        setInfo('If that account exists, a reset link is on its way.');
      }
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Hero */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-steel-900 px-6 py-8 text-white lg:w-[46%] lg:px-12 lg:py-12">
        <div className="relative">
          <AppLockup size="lg" />
        </div>
        <div className="relative mt-8 lg:mt-0">
          <span className="bcs-rule" aria-hidden="true" />
          <h1 className="text-3xl leading-[1.1] text-white sm:text-4xl">
            {GRIT.map(([first, rest]) => <span key={first} className="block"><span className="text-hivis-500">{first}</span>{rest}</span>)}
          </h1>
          <p className="mt-4 max-w-md text-steel-300">
            Scaffolders, riggers, doggers, crane operators and site leaders on WA resources and construction sites. Crews, safety records, scaffolds and plant in one app.
          </p>
        </div>
        <div className="relative mt-8 hidden text-xs text-steel-300 lg:block"><p>{LEGAL_LINE}</p><ContactLine className="mt-1" /></div>
      </div>

      {/* Form */}
      <div className="flex flex-1 items-start justify-center bg-steel-100 px-4 py-8 lg:items-center">
        <div className="w-full max-w-md">
          <div className="card p-6">
            <h2 className="text-3xl">{mode === 'reset' ? 'Reset password' : mode === 'signup' ? 'Create account' : 'Sign in'}</h2>
            <p className="mb-5 mt-1 text-sm text-steel-600">
              {mode === 'reset' ? "We'll email you a link to set a new password."
                : mode === 'signup' ? 'The first account created becomes the Leader. Anyone else should use the invitation they were sent; accounts created here wait for a Leader to activate them.'
                : 'Use the email address your invitation was sent to.'}
            </p>
            {framed && mode === 'password' && (
              <p className="-mt-2 mb-4 border-l-4 border-hivis-500 bg-steel-50 px-3 py-2 text-sm text-steel-700">
                Inside SharePoint, sign in with your password. An emailed link opens in a new browser tab instead of here.
              </p>
            )}
            <form onSubmit={submit} className="space-y-4">
              {mode === 'signup' && (
                <Field label="Full name" htmlFor="fullname">
                  <Input id="fullname" autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
                </Field>
              )}
              <Field label="Email" htmlFor="email">
                <Input id="email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com.au" />
              </Field>
              {(mode === 'password' || mode === 'signup') && (
                <Field label="Password" htmlFor="password" hint={mode === 'signup' ? 'At least 8 characters' : undefined}>
                  <Input id="password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required={!demo} value={password} onChange={(e) => setPassword(e.target.value)} />
                </Field>
              )}
              {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
              {info && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">{info}</p>}
              <Button type="submit" size="lg" block loading={busy}
                icon={mode === 'password' ? <KeyRound className="h-5 w-5" /> : mode === 'magic' ? <Mail className="h-5 w-5" /> : mode === 'signup' ? <UserPlus className="h-5 w-5" /> : <RotateCcw className="h-5 w-5" />}>
                {mode === 'password' ? 'Sign in' : mode === 'magic' ? 'Email me a sign-in link' : mode === 'signup' ? 'Create account' : 'Send reset link'}
              </Button>
            </form>
            <div className="mt-4 flex flex-wrap justify-between gap-2 text-sm font-semibold">
              {mode !== 'password'
                ? <button className="text-brand-700 hover:underline" onClick={() => setMode('password')}>Sign in with password</button>
                : <button className="text-brand-700 hover:underline" onClick={() => setMode('magic')}>Email me a link instead</button>}
              {mode !== 'reset' && mode !== 'signup' && <button className="text-steel-600 hover:underline" onClick={() => setMode('reset')}>Forgot password?</button>}
            </div>
            {!demo && mode !== 'signup' && (
              <p className="mt-4 border-t border-steel-200 pt-4 text-sm text-steel-600">
                Setting up for the first time?{' '}
                <button className="font-semibold text-brand-700 hover:underline" onClick={() => { setMode('signup'); setError(null); setInfo(null); }}>Create the first account</button>
              </p>
            )}
          </div>

          {demo && api.demoAccounts && (
            <div className="card mt-4 p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xl">Demo accounts</h3>
                <Badge color="amber">Sample data</Badge>
              </div>
              <p className="mb-3 text-sm text-steel-600">
                This is a demo with sample data. Pick a person to see the app as a Leader, an employee or a contractor.
                Anything you change stays in this browser only; use “Reset demo data” to start again.
              </p>
              <div className="space-y-2">
                {api.demoAccounts().map((a) => (
                  <button key={a.id} onClick={() => api.demoSignIn!(a.id)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl border-2 border-steel-200 bg-white px-4 py-2 text-left hover:border-brand-400 hover:bg-brand-50">
                    <span className="min-w-0">
                      <span className="block font-bold text-steel-900">{a.label}</span>
                      <span className="block truncate text-xs text-steel-500">{a.description}</span>
                    </span>
                    <Badge color={ROLE_COLOR[a.role]}>{ROLE_LABEL[a.role]}</Badge>
                  </button>
                ))}
              </div>
              <button className="mt-3 text-xs font-semibold text-steel-500 hover:underline"
                onClick={() => { api.demoReset?.(); setInfo('Demo data reset.'); }}>
                Reset demo data
              </button>
            </div>
          )}
          <div className="mt-6 text-center text-xs text-steel-500 lg:hidden"><p>{LEGAL_LINE}</p><ContactLine className="mt-1" /></div>
        </div>
      </div>
    </div>
  );
}
