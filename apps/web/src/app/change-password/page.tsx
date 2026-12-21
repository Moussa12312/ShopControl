'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api-client';
import { AppShell } from '@/components/layout/AppShell';
import { useAuth } from '@/components/providers/AuthProvider';

export default function ForceChangePasswordPage() {
  const router = useRouter();
  const { user, refreshMe } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('Les deux nouveaux mots de passe ne correspondent pas.');
      return;
    }
    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      setError(
        'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre.',
      );
      return;
    }

    setBusy(true);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      await refreshMe();
      if (user?.role === 'SUPER_ADMIN') router.replace('/admin');
      else if (user?.role === 'PARTNER') router.replace('/partner');
      else if (user?.role === 'OWNER') router.replace('/owner');
      else router.replace('/agent');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de modifier le mot de passe.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      allowedRoles={['SUPER_ADMIN', 'OWNER', 'AGENT', 'PARTNER']}
      title="Sécurité du compte"
      subtitle="Remplacement obligatoire de votre code provisoire de connexion"
    >
      <div className="mx-auto max-w-md py-4">
        <div className="sc-card space-y-5 p-6">
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="font-extrabold">Modification obligatoire dès la 1re connexion</p>
              <p className="mt-1 text-amber-900/90">
                Votre boutique a été initialisée avec un code provisoire numérique (0–9). Saisissez-le puis choisissez votre mot de passe personnel pour accéder à votre espace.
              </p>
            </div>
          </div>

          {error ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Code provisoire ou mot de passe actuel *
              </label>
              <div className="relative mt-1">
                <input
                  type={showPwd ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Code numérique reçu"
                  className="sc-input pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                >
                  {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Nouveau mot de passe personnel *
              </label>
              <input
                type={showPwd ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min. 8 caractères (Maj, min, chiffre)"
                className="sc-input mt-1"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Confirmer le nouveau mot de passe *
              </label>
              <input
                type={showPwd ? 'text' : 'password'}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Répétez le mot de passe"
                className="sc-input mt-1"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="sc-btn-primary w-full justify-center py-3 text-sm"
            >
              <KeyRound className="h-4 w-4" />
              <span>{busy ? 'Enregistrement…' : 'Enregistrer et accéder à mon espace'}</span>
            </button>
          </form>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <Lock className="h-3.5 w-3.5" />
            Protégé par chiffrement Argon2id
          </p>
        </div>
      </div>
    </AppShell>
  );
}
