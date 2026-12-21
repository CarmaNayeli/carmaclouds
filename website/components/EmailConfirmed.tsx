'use client';

import { useEffect, useState } from 'react';

// The same public project URL and anon key the extension ships with.
const SUPABASE_URL = 'https://luiesmfjdcmpywavvfqm.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx1aWVzbWZqZGNtcHl3YXZ2ZnFtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk4ODYxNDksImV4cCI6MjA4NTQ2MjE0OX0.oqjHFf2HhCLcanh0HVryoQH7iSV7E9dHHZJdYehxZ0U';

type Step = 'loading' | 'confirmed' | 'expired' | 'sent' | 'plain';

export default function EmailConfirmed() {
  const [step, setStep] = useState<Step>('loading');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Coming back from the email link: the result is in the address fragment.
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    if (params.get('error') || params.get('error_code')) setStep('expired');
    else if (params.get('access_token')) setStep('confirmed');
    else setStep('plain');
    // Keep the one-time token out of the browser history.
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  async function resend(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const redirectTo = `${window.location.origin}/confirmed`;
      const response = await fetch(`${SUPABASE_URL}/auth/v1/resend?redirect_to=${encodeURIComponent(redirectTo)}`, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'signup', email: email.trim() }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        const message = body.msg || body.message || body.error_description || '';
        if (response.status === 429 || /rate limit|seconds/i.test(message)) {
          throw new Error('Too many emails have been sent for now. Please try again in a few minutes.');
        }
        throw new Error(message || `Something went wrong (${response.status}). Please try again.`);
      }
      setStep('sent');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const input = 'w-full px-3 py-2 rounded bg-[#1a1a1a] border border-gray-700 text-white focus:outline-none focus:border-[#16a75a]';
  const button = 'w-full py-2 rounded bg-[#16a75a] hover:bg-[#1ec96e] text-black font-semibold disabled:opacity-50';

  const title = { loading: '', confirmed: 'Your email is confirmed', expired: 'That link didn\u2019t work', sent: 'Check your email', plain: 'Confirm your email' }[step];

  return (
    <div className="space-y-4">
      {title && <h1 className="text-3xl font-bold mt-6 mb-6 text-white">{title}</h1>}
      {step === 'confirmed' && (
        <>
          <p className="text-gray-300">
            Your CarmaClouds account is ready. Go back to the CarmaClouds extension, Owlbear Rodeo or Foundry and sign in
            with your email and password.
          </p>
          <p className="text-gray-400 text-sm">You can close this page.</p>
        </>
      )}
      {(step === 'expired' || step === 'plain') && (
        <form onSubmit={resend} className="space-y-4">
          <p className="text-gray-300">
            {step === 'expired'
              ? 'That link has already been used or has expired. If you can sign in, your account is ready. If not, enter your email and we\u2019ll send a new link.'
              : 'Didn\u2019t get the email to confirm your account? Enter your email and we\u2019ll send it again.'}
          </p>
          <input className={input} type="email" required autoComplete="email" placeholder="your@email.com"
            value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className={button} type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send a new link'}</button>
        </form>
      )}
      {step === 'sent' && (
        <p className="text-gray-300">
          If <strong className="text-white">{email.trim()}</strong> has an account waiting to be confirmed, a new link is on
          its way. It comes from CarmaClouds; check your spam folder if you don&rsquo;t see it.
        </p>
      )}
      {error && <p className="text-red-400 text-sm" role="alert">{error}</p>}
    </div>
  );
}
