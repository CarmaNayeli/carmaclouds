'use client';

import { useEffect, useState } from 'react';

// The same public project URL and anon key the extension ships with.
const SUPABASE_URL = 'https://luiesmfjdcmpywavvfqm.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx1aWVzbWZqZGNtcHl3YXZ2ZnFtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk4ODYxNDksImV4cCI6MjA4NTQ2MjE0OX0.oqjHFf2HhCLcanh0HVryoQH7iSV7E9dHHZJdYehxZ0U';

type Step = 'ask' | 'sent' | 'choose' | 'done';

async function authRequest(path: string, init: RequestInit, accessToken?: string) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    ...init,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const message = body.msg || body.message || body.error_description || '';
    if (response.status === 429 || /rate limit/i.test(message)) {
      throw new Error('Too many emails have been sent for now. Please try again in an hour.');
    }
    throw new Error(message || `Something went wrong (${response.status}). Please try again.`);
  }
}

export default function ResetPassword() {
  const [step, setStep] = useState<Step>('ask');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Coming back from the email link: the session is in the address fragment.
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    if (params.get('error_description')) {
      setError(`${params.get('error_description')}. Ask for a new link below.`);
    } else if (params.get('type') === 'recovery' && params.get('access_token')) {
      setAccessToken(params.get('access_token') || '');
      setStep('choose');
    }
    // Keep the one-time token out of the browser history.
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  async function sendLink(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const redirectTo = `${window.location.origin}/reset-password`;
      await authRequest(`recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setStep('sent');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (password.length < 6) return setError('Your password needs at least 6 characters.');
    if (password !== confirm) return setError('The two passwords are not the same.');
    setBusy(true);
    try {
      await authRequest('user', { method: 'PUT', body: JSON.stringify({ password }) }, accessToken);
      // This page has no further use for the session.
      await authRequest('logout', { method: 'POST' }, accessToken).catch(() => {});
      setAccessToken('');
      setStep('done');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const input = 'w-full px-3 py-2 rounded bg-[#1a1a1a] border border-gray-700 text-white focus:outline-none focus:border-[#16a75a]';
  const button = 'w-full py-2 rounded bg-[#16a75a] hover:bg-[#1ec96e] text-black font-semibold disabled:opacity-50';

  return (
    <div className="space-y-4">
      {step === 'ask' && (
        <form onSubmit={sendLink} className="space-y-4">
          <p className="text-gray-300">
            Enter the email you use for your CarmaClouds account. We&rsquo;ll send you a link to choose a new password.
          </p>
          <input className={input} type="email" required autoComplete="email" placeholder="your@email.com"
            value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className={button} type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
        </form>
      )}

      {step === 'sent' && (
        <p className="text-gray-300">
          If an account uses <strong className="text-white">{email.trim()}</strong>, an email with a reset link is on its way.
          Open it on this device and you&rsquo;ll come back here to choose a new password. Check your spam folder if it
          doesn&rsquo;t arrive within a few minutes.
        </p>
      )}

      {step === 'choose' && (
        <form onSubmit={savePassword} className="space-y-4">
          <p className="text-gray-300">Choose a new password for your CarmaClouds account.</p>
          <input className={input} type="password" required minLength={6} autoComplete="new-password"
            placeholder="New password (min 6 characters)" value={password} onChange={(e) => setPassword(e.target.value)} />
          <input className={input} type="password" required minLength={6} autoComplete="new-password"
            placeholder="Type it again" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          <button className={button} type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
        </form>
      )}

      {step === 'done' && (
        <p className="text-gray-300">
          Your password has been changed. Sign in with it in the CarmaClouds extension or in OwlCloud.
        </p>
      )}

      {error && <p className="text-red-400 text-sm" role="alert">{error}</p>}
    </div>
  );
}
