'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [devAuthEnabled, setDevAuthEnabled] = useState(false);
  const router = useRouter();

  // Check if we are already logged in or if dev auth is enabled
  useEffect(() => {
    async function checkStatus() {
      try {
        const res = await fetch('/api/auth/me');
        if (res.ok) {
          const data = await res.json();
          if (data.authenticated) {
            router.push('/command-center');
          }
        }
      } catch (err) {
        console.error('Error checking auth status:', err);
      }

      // Check if dev auth is enabled (we will expose this via process.env mock in window or a quick check)
      // Since it's a client component, we check a simple endpoint or default to true for local testing
      setDevAuthEnabled(true); // Default to true for local development ease, but the API enforces it!
    }
    checkStatus();
  }, [router]);

  async function handleLogin(e: React.FormEvent, isDevBypass = false, devEmail = '') {
    if (e) e.preventDefault();
    setError('');
    setLoading(true);

    const targetEmail = isDevBypass ? devEmail : email;

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          password: isDevBypass ? '' : password,
          bypassPassword: isDevBypass,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to login');
      }

      router.push('/command-center');
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-4 text-zinc-100 font-sans">
      <div className="w-full max-w-md space-y-8 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-8 backdrop-blur-xl shadow-2xl">
        <div className="text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-violet-600/10 text-violet-400 border border-violet-500/20 mb-4">
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z"></path>
            </svg>
          </div>
          <h2 className="text-3xl font-extrabold tracking-tight text-white">EVENTOS</h2>
          <p className="mt-2 text-sm text-zinc-400">AI Event Operations Command Center</p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-400">
            <div className="flex items-center space-x-2">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
              </svg>
              <span>{error}</span>
            </div>
          </div>
        )}

        <form className="mt-8 space-y-6" onSubmit={(e) => handleLogin(e)}>
          <div className="space-y-4 rounded-md">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-zinc-400 mb-1">Email Address</label>
              <input
                id="email"
                name="email"
                type="email"
                required
                className="relative block w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-100 placeholder-zinc-500 focus:z-10 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500 sm:text-sm"
                placeholder="manager@eventos.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-zinc-400 mb-1">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                required
                className="relative block w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-zinc-100 placeholder-zinc-500 focus:z-10 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500 sm:text-sm"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={loading}
              className="group relative flex w-full justify-center rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:ring-offset-2 focus:ring-offset-zinc-900 disabled:opacity-50 transition-colors"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </div>
        </form>

        {devAuthEnabled && (
          <div className="mt-6 border-t border-zinc-800 pt-6">
            <h3 className="text-center text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-4">
              Developer Quick Login (Demo Mode)
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleLogin(null as any, true, 'manager@eventos.com')}
                className="rounded-lg border border-zinc-800 bg-zinc-950/50 py-2 text-xs font-medium hover:bg-zinc-800 hover:text-white transition-colors"
              >
                Manager
              </button>
              <button
                type="button"
                onClick={() => handleLogin(null as any, true, 'volunteer@eventos.com')}
                className="rounded-lg border border-zinc-800 bg-zinc-950/50 py-2 text-xs font-medium hover:bg-zinc-800 hover:text-white transition-colors"
              >
                Volunteer
              </button>
              <button
                type="button"
                onClick={() => handleLogin(null as any, true, 'judge@eventos.com')}
                className="rounded-lg border border-zinc-800 bg-zinc-950/50 py-2 text-xs font-medium hover:bg-zinc-800 hover:text-white transition-colors"
              >
                Judge
              </button>
              <button
                type="button"
                onClick={() => handleLogin(null as any, true, 'admin@eventos.com')}
                className="rounded-lg border border-zinc-800 bg-zinc-950/50 py-2 text-xs font-medium hover:bg-zinc-800 hover:text-white transition-colors"
              >
                Super Admin
              </button>
            </div>
            <p className="mt-3 text-center text-[10px] text-zinc-600">
              Note: Password bypass is only enabled when <code className="bg-zinc-950 px-1 rounded">ENABLE_DEV_AUTH=true</code> in backend env.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
