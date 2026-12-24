'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Store,
} from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api-client';
import { useAuth } from '@/components/providers/AuthProvider';
import { AuthCenteredLayout } from '@/components/layout/AuthCenteredLayout';

export default function LoginPage() {
  const router = useRouter();
  const { refreshMe } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const redirectAfterLogin = async (
    role: string,
    mustSetupTwoFactor: boolean,
    mustChangePassword?: boolean,
  ) => {
    await refreshMe();
    if (mustChangePassword) {
      router.replace('/change-password');
      return;
    }
    if (mustSetupTwoFactor) {
      router.replace('/setup-2fa');
      return;
    }
    if (role === 'SUPER_ADMIN') router.replace('/admin');
    else if (role === 'PARTNER') router.replace('/partner');
    else if (role === 'OWNER') router.replace('/owner');
    else router.replace('/agent');
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<
        | { requiresTwoFactor: true; challengeToken: string }
        | {
            requiresTwoFactor: false;
            user: { role: string; mustSetupTwoFactor: boolean; mustChangePassword?: boolean };
          }
      >('/auth/login', {
        method: 'POST',
        body: {
          email,
          password,
          deviceName: typeof navigator !== 'undefined' ? navigator.platform : 'Navigateur',
        },
        skipRefresh: true,
      });

      if (res.requiresTwoFactor) {
        setChallengeToken(res.challengeToken);
      } else {
        await redirectAfterLogin(res.user.role, res.user.mustSetupTwoFactor, res.user.mustChangePassword);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erreur lors de la connexion.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeToken) return;
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{
        user: { role: string; mustSetupTwoFactor: boolean; mustChangePassword?: boolean };
      }>('/auth/2fa/verify-login', {
        method: 'POST',
        body: { challengeToken, code: totpCode },
        skipRefresh: true,
      });
      await redirectAfterLogin(res.user.role, res.user.mustSetupTwoFactor, res.user.mustChangePassword);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Code 2FA invalide.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCenteredLayout
      activeTab="login"
      maxWidth="sm"
      badge={
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1 text-[11px] font-extrabold text-emerald-900">
          <ShieldCheck className="h-3.5 w-3.5 text-brand-600" />
          <span>{challengeToken ? 'Double authentification (2FA)' : 'Connexion sécurisée'}</span>
        </span>
      }
      title={challengeToken ? 'Vérification en 2 étapes' : 'Se connecter'}
      subtitle={
        challengeToken
          ? 'Saisissez le code à 6 chiffres généré par votre application d’authentification.'
          : 'Accédez à votre boutique, votre caisse POS ou votre espace partenaire.'
      }
    >
      {error ? (
        <div
          role="alert"
          className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          {error}
        </div>
      ) : null}

      {!challengeToken ? (
        <form onSubmit={handleLoginSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-xs font-semibold text-slate-700">
              Adresse e-mail
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ex. contact@maboutique.com"
                className="block w-full rounded-xl border border-slate-200 bg-slate-50/60 py-3 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-forest-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-500/10"
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-semibold text-slate-700">
              Mot de passe
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="block w-full rounded-xl border border-slate-200 bg-slate-50/60 py-3 pl-10 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-forest-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-500/10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-forest-900 px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-forest-800 active:scale-[0.99] disabled:opacity-60"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? 'Connexion en cours…' : 'Se connecter'}</span>
            <ArrowRight className="h-4 w-4 opacity-80" aria-hidden="true" />
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyTotp} className="space-y-4">
          <div>
            <label htmlFor="totp" className="block text-xs font-semibold text-slate-700">
              Code d’authentification à 6 chiffres
            </label>
            <input
              id="totp"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoFocus
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="mt-1.5 block w-full rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3.5 text-center font-mono text-xl font-bold tracking-[0.4em] text-slate-900 transition focus:border-forest-900 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-500/10"
            />
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setChallengeToken(null);
                setTotpCode('');
                setError(null);
              }}
              className="rounded-full border border-slate-200 bg-white px-4 py-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              Retour
            </button>
            <button
              type="submit"
              disabled={busy || totpCode.length !== 6}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-forest-900 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-forest-800 disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              <span>{busy ? 'Vérification…' : 'Valider le code'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Raccourcis clairs vers les créations de compte */}
      <div className="mt-6 grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-5 sm:grid-cols-2">
        <Link
          href="/register"
          className="flex items-center justify-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3.5 py-2.5 text-xs font-bold text-forest-900 transition hover:border-forest-900/30 hover:bg-emerald-50"
        >
          <Store className="h-3.5 w-3.5 text-brand-600" />
          <span>Créer une boutique</span>
        </Link>
        <Link
          href="/partners/register"
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
        >
          <Sparkles className="h-3.5 w-3.5 text-brand-600" />
          <span>Devenir partenaire</span>
        </Link>
      </div>
    </AuthCenteredLayout>
  );
}
