'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Eye,
  EyeOff,
  MapPin,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api-client';
import { useAuth } from '@/components/providers/AuthProvider';

export default function PartnerRegisterPage() {
  const router = useRouter();
  const { refreshMe } = useAuth();

  const [form, setForm] = useState({
    fullName: '',
    phone: '+223',
    city: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (form.password !== form.confirmPassword) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    if (
      form.password.length < 8 ||
      !/[A-Z]/.test(form.password) ||
      !/[a-z]/.test(form.password) ||
      !/[0-9]/.test(form.password)
    ) {
      setError(
        'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre.',
      );
      return;
    }

    setBusy(true);
    try {
      await apiFetch('/auth/register-partner', {
        method: 'POST',
        body: {
          fullName: form.fullName.trim(),
          phone: form.phone.trim(),
          city: form.city.trim(),
          email: form.email.trim().toLowerCase(),
          password: form.password,
          deviceName: typeof navigator !== 'undefined' ? navigator.platform : 'Navigateur',
        },
        skipRefresh: true,
      });
      await refreshMe();
      router.replace('/partner');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de créer le compte partenaire.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#f4f8f7] lg:grid lg:grid-cols-12 lg:bg-white">
      {/* Panneau gauche Obsidian Emerald */}
      <div
        className="obsidian-hero flex flex-col justify-between px-4 py-5 text-white sm:px-8 sm:py-7 lg:col-span-5 lg:min-h-screen lg:px-10 lg:py-10"
        style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top, 0px))' }}
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-2">
            <Link href="/" className="flex items-center gap-2.5 hover:opacity-90">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-forest-700 text-sm font-black text-white shadow-sm ring-1 ring-white/20">
                SC
              </span>
              <div>
                <p className="text-base font-extrabold tracking-tight">ShopControl</p>
                <p className="text-[11px] text-emerald-200/75">Programme Partenaires</p>
              </div>
            </Link>
            <Link
              href="/login"
              className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
            >
              Déjà inscrit ?
            </Link>
          </div>

          <div className="space-y-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-limeglow-400/20 px-3 py-1 text-[11px] font-extrabold text-limeglow-300">
              <Sparkles className="h-3.5 w-3.5" />
              Inscription gratuite · Activation immédiate
            </span>
            <h1 className="text-2xl font-extrabold leading-tight sm:text-3xl">
              Devenez partenaire ShopControl et touchez 20 % à vie.
            </h1>
            <p className="text-xs leading-relaxed text-emerald-100/85 sm:text-sm">
              Recommandez ShopControl aux commerçants de votre ville (boutiques, pharmacies, restaurants, supérettes…) et percevez <strong>20 % sur chaque paiement encaissé</strong>, renouvellements compris.
            </p>
          </div>

          <div className="grid gap-2.5 text-xs">
            {[
              {
                icon: Award,
                title: 'Attribution durable au 1er partenaire',
                desc: 'Chaque client apporté reste rattaché à votre identifiant partenaire tant qu’il reste sur ShopControl.',
              },
              {
                icon: Wallet,
                title: 'Retrait dès 10 000 FCFA',
                desc: 'Orange Money, Wave, Moov Money, MTN MoMo ou virement sans pièce d’identité obligatoire (48–72h ouvrables).',
              },
              {
                icon: ShieldCheck,
                title: '2 méthodes de prospection',
                desc: 'Partagez votre lien personnel en ligne ou inscrivez directement les commerçants sur le terrain.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="sc-dark-glass flex items-start gap-3 p-3.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-limeglow-400/20 text-limeglow-400">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="font-bold text-white">{item.title}</p>
                    <p className="mt-0.5 text-[11px] text-emerald-100/80">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-6 hidden items-center justify-between text-xs text-emerald-200/70 lg:flex">
          <Link href="/" className="inline-flex items-center gap-1 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour à l’accueil
          </Link>
          <span>Zéro frais d’inscription · Zéro MLM</span>
        </div>
      </div>

      {/* Formulaire d'inscription Partenaire */}
      <div className="flex flex-1 flex-col justify-center px-4 py-6 sm:px-8 lg:col-span-7 lg:bg-white lg:px-12">
        <div className="mx-auto w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card sm:p-7 lg:border-0 lg:p-0 lg:shadow-none">
          <div className="mb-5">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-extrabold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Compte activé automatiquement
            </span>
            <h2 className="mt-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
              Devenir partenaire ShopControl
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Vous recevrez immédiatement votre code partenaire et votre lien personnel. Aucune pièce d’identité n’est obligatoire pour prospecter ou retirer vos commissions.
            </p>
          </div>

          {error ? (
            <div role="alert" className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-semibold text-rose-700">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Nom complet *</label>
              <input
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Ex. Ibrahim Diallo"
                className="sc-input mt-1"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Numéro de téléphone *
                </label>
                <input
                  required
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+223 70 00 00 00"
                  className="sc-input mt-1"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Ville de résidence *
                </label>
                <div className="relative mt-1">
                  <MapPin className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    required
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="Ex. Bamako"
                    className="sc-input pl-9"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Adresse e-mail *</label>
              <input
                required
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="ibrahim@exemple.com"
                className="sc-input mt-1"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Mot de passe *</label>
                <div className="relative mt-1">
                  <input
                    required
                    type={showPwd ? 'text' : 'password'}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder="8+ car. (Maj, min, chiffre)"
                    className="sc-input pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                  >
                    {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Confirmer *</label>
                <input
                  required
                  type={showPwd ? 'text' : 'password'}
                  value={form.confirmPassword}
                  onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                  placeholder="Répétez"
                  className="sc-input mt-1"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="sc-btn-primary mt-2 w-full justify-center rounded-full py-3.5 text-sm shadow-sm"
            >
              <span>{busy ? 'Création de votre espace…' : 'Inscription gratuite — Accéder à mon espace'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-500">
            Vous gérez plutôt une boutique ?{' '}
            <Link href="/register" className="font-bold text-brand-700 hover:underline">
              Créer une boutique commerçant
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
