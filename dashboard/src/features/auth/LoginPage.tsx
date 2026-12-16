import { CalendarDays, Clock3, FileChartColumn, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button, Field, Input } from '@/components/ui';
import { errorMessage } from '@/lib/core';
import { useAuth } from './AuthProvider';

const FEATURES = [
  { icon: Clock3, text: 'Live floor: planned vs actual, in real time' },
  { icon: ShieldCheck, text: 'Review, correct and approve time entries' },
  { icon: CalendarDays, text: 'Plan weekly shifts for your team' },
  { icon: FileChartColumn, text: 'Hours, overtime and late arrivals — export to CSV' },
];

export function LoginPage() {
  const { signIn, resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Enter a valid email address');
    if (!password) return setError('Enter your password');
    setLoading(true);
    try {
      await signIn(email.trim().toLowerCase(), password);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function forgot() {
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Enter your email first, then click “Forgot password?”');
    await resetPassword(email.trim().toLowerCase()).catch(() => undefined);
    toast.success('If an account exists, a reset link is on its way.');
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#1b1916] p-12 text-[#f2ede4] lg:flex lg:flex-col">
        <div className="relative flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="size-10" />
          <span className="font-display text-xl font-bold">Time Tracker</span>
        </div>
        {/* Signature visual: the shift ring from the mobile app, at poster scale. */}
        <svg viewBox="0 0 400 400" className="pointer-events-none absolute -right-24 top-1/2 size-[34rem] -translate-y-1/2 opacity-95" aria-hidden>
          <circle cx="200" cy="200" r="150" fill="none" stroke="#2e2a25" strokeWidth="26" />
          <path d="M200 50 A150 150 0 1 1 61.4 257.4" fill="none" stroke="#ff5b1f" strokeWidth="26" />
          <path d="M61.4 257.4 A150 150 0 0 1 52.6 172" fill="none" stroke="#f5b83d" strokeOpacity=".45" strokeWidth="14" />
          <path d="M52.6 172 A150 150 0 0 1 140 62.5" fill="none" stroke="#ff5b1f" strokeWidth="26" />
          <path d="M200 26 A174 174 0 0 1 300 57.6" fill="none" stroke="#f2ede4" strokeWidth="9" strokeLinecap="round" />
          {Array.from({ length: 16 }, (_, i) => {
            const a = ((i * 22.5 - 90) * Math.PI) / 180;
            return <line key={i} x1={200 + 186 * Math.cos(a)} y1={200 + 186 * Math.sin(a)} x2={200 + (i === 0 ? 200 : 194) * Math.cos(a)} y2={200 + (i === 0 ? 200 : 194) * Math.sin(a)} stroke={i === 0 ? '#f2ede4' : '#3a352f'} strokeWidth={i === 0 ? 3 : 2} strokeLinecap="round" />;
          })}
          <text x="200" y="196" textAnchor="middle" fill="#f2ede4" fontFamily="Geist Mono Variable, monospace" fontWeight="600" fontSize="44">07:42:18</text>
          <text x="200" y="230" textAnchor="middle" fill="#a69e91" fontFamily="Geist Mono Variable, monospace" fontSize="14" letterSpacing="3">WORKING</text>
        </svg>
        <div className="relative mt-auto max-w-sm">
          <h2 className="text-4xl leading-[1.05] font-bold">
            Every hour,
            <br />
            <span className="text-[#ff5b1f]">accounted for.</span>
          </h2>
          <p className="mt-3 text-[#a69e91]">The admin console for your team's time clock.</p>
          <ul className="mt-8 space-y-3">
            {FEATURES.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-[#d9d2c6]">
                <span className="grid size-8 place-items-center rounded-full bg-white/8">
                  <Icon className="size-4" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <main className="flex items-center justify-center p-6 sm:p-12">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5" noValidate>
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <img src="/favicon.svg" alt="" className="size-9" />
            <span className="font-semibold">Time Tracker</span>
          </div>
          <div>
            <h1 className="text-3xl font-bold">Sign in</h1>
            <p className="mt-1 text-muted">Admin and manager accounts only.</p>
          </div>
          {error ? (
            <div role="alert" className="rounded-lg bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger">
              {error}
            </div>
          ) : null}
          <Field label="Email" htmlFor="email">
            <Input id="email" type="email" autoComplete="email" placeholder="admin@company.com" value={email} onChange={(e) => setEmail(e.target.value)} className="h-10" />
          </Field>
          <Field label="Password" htmlFor="password">
            <Input id="password" type="password" autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className="h-10" />
          </Field>
          <div className="flex justify-end">
            <button type="button" onClick={forgot} className="text-[13px] font-medium text-accent-text hover:underline">
              Forgot password?
            </button>
          </div>
          <Button type="submit" loading={loading} className="h-11 w-full">
            Sign in
          </Button>
        </form>
      </main>
    </div>
  );
}
