'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  KeyRound,
  Laptop,
  LogOut,
  ShieldCheck,
  User,
} from 'lucide-react';
import { formatDateTimeInTimezone, USER_ROLE_LABELS } from '@shopcontrol/shared';
import { apiFetch, ApiError } from '@/lib/api-client';
import { useAuth } from '@/components/providers/AuthProvider';
import { AppShell } from '@/components/layout/AppShell';
import { ThemeColorPicker } from '@/components/ui/ThemeColorPicker';
import { LoadingSkeleton } from '@/components/ui/StateViews';

interface SessionRow {
  id: string;
  deviceName: string;
  ipAddress: string | null;
  lastActiveAt: string;
  isCurrent: boolean;
}

export default function AdminProfilePage() {
  const { user, refreshMe } = useAuth();

  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [themeColor, setThemeColor] = useState<string | null>(user?.themeColor ?? null);
  const [savingTheme, setSavingTheme] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const list = await apiFetch<SessionRow[]>('/auth/sessions');
      setSessions(Array.isArray(list) ? list : []);
    } catch {
      setSessions([]);
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    setThemeColor(user?.themeColor ?? null);
  }, [user?.themeColor]);

  const handleSaveThemeColor = async () => {
    setSavingTheme(true);
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/auth/preferences', {
        method: 'PATCH',
        body: { themeColor },
      });
      await refreshMe();
      setMsg('Couleur de l’espace Super Admin enregistrée.');
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Enregistrement de la couleur impossible.');
    } finally {
      setSavingTheme(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    if (newPassword !== confirmPassword) {
      setErr('La confirmation ne correspond pas au nouveau mot de passe.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMsg('Votre mot de passe Super Admin a été modifié avec succès.');
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Impossible de modifier le mot de passe.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setBusy(true);
    try {
      await apiFetch(`/auth/sessions/${sessionId}`, { method: 'DELETE' });
      setMsg('Session déconnectée.');
      await loadSessions();
    } catch (error) {
      setErr(error instanceof ApiError ? error.message : 'Action refusée.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      allowedRoles={['SUPER_ADMIN']}
      title="Mon profil & Paramètres du compte"
      subtitle="Identité administrateur, double authentification (2FA), mot de passe et sessions actives."
    >
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Carte identité & statut 2FA */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sc-card flex min-w-0 items-center gap-3 p-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-forest-900 text-limeglow-400">
              <User className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500">
                {user ? USER_ROLE_LABELS[user.role] : 'Super Admin'}
              </p>
              <p className="truncate text-sm font-bold text-slate-900">{user?.fullName || '—'}</p>
              <p className="truncate text-xs text-slate-500">{user?.email || '—'}</p>
            </div>
          </div>

          <div className="sc-card flex min-w-0 items-center justify-between gap-3 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  user?.totpEnabled
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500">Double authentification</p>
                <p className="text-sm font-bold text-slate-900">
                  {user?.totpEnabled ? '2FA activée' : 'Non activée'}
                </p>
              </div>
            </div>
            <Link
              href="/setup-2fa"
              className="shrink-0 rounded-xl bg-forest-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-forest-800 transition"
            >
              {user?.totpEnabled ? 'Gérer 2FA' : 'Activer 2FA'}
            </Link>
          </div>
        </div>

        {msg ? (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{msg}</span>
          </div>
        ) : null}

        {err ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800"
          >
            {err}
          </div>
        ) : null}

        {/* Thème couleur Super Admin */}
        <section className="sc-card p-4 sm:p-5 space-y-4">
          <ThemeColorPicker
            value={themeColor}
            onChange={setThemeColor}
            disabled={savingTheme}
            helperText="Personnalise toutes les surfaces vertes de votre espace Super Admin. Les fiches et tableaux restent identiques."
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingTheme}
              onClick={handleSaveThemeColor}
              className="rounded-xl bg-forest-900 px-4 py-2 text-xs font-bold text-white hover:bg-forest-800 disabled:opacity-50"
            >
              {savingTheme ? 'Enregistrement…' : 'Enregistrer cette couleur'}
            </button>
          </div>
        </section>

        {/* Mot de passe */}
        <section className="sc-card p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-brand-700" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">Changer mon mot de passe</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Au moins 8 caractères dont une majuscule, une minuscule et un chiffre.
          </p>

          <form onSubmit={handlePasswordChange} className="mt-4 space-y-3">
            <div>
              <label htmlFor="curPwd" className="mb-1 block text-xs font-medium text-slate-700">
                Mot de passe actuel
              </label>
              <input
                id="curPwd"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="sc-input"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="newPwd" className="mb-1 block text-xs font-medium text-slate-700">
                  Nouveau mot de passe
                </label>
                <input
                  id="newPwd"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="sc-input"
                />
              </div>
              <div>
                <label htmlFor="confPwd" className="mb-1 block text-xs font-medium text-slate-700">
                  Confirmer
                </label>
                <input
                  id="confPwd"
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="sc-input"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-forest-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-forest-800 disabled:opacity-50"
            >
              {busy ? 'Mise à jour…' : 'Enregistrer le mot de passe'}
            </button>
          </form>
        </section>

        {/* Sessions connectées */}
        <section className="sc-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Laptop className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">Mes sessions actives</h2>
          </div>
          {loadingSessions ? (
            <LoadingSkeleton rows={2} />
          ) : sessions.length === 0 ? (
            <p className="text-xs text-slate-500">Aucune autre session ouverte.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {sessions.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">
                      {s.deviceName}{' '}
                      {s.isCurrent ? (
                        <span className="ml-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          Cet appareil
                        </span>
                      ) : null}
                    </p>
                    <p className="text-slate-500">
                      {s.ipAddress || 'IP locale'} · {formatDateTimeInTimezone(s.lastActiveAt)}
                    </p>
                  </div>
                  {!s.isCurrent ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRevokeSession(s.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      Déconnecter
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
