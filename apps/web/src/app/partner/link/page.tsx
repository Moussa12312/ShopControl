'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Download, Link2, MessageCircle, QrCode, ShieldCheck } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api-client';
import { AppShell } from '@/components/layout/AppShell';
import { PartnerPageHeader } from '@/components/partner/PartnerPageHeader';
import { ErrorState, LoadingSkeleton } from '@/components/ui/StateViews';

interface PartnerQrPayload {
  partnerCode: string;
  referralUrl: string;
  pngDataUrl: string;
}

export default function PartnerLinkPage() {
  const [data, setData] = useState<PartnerQrPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const res = await apiFetch<PartnerQrPayload>(
        `/partner/qr${origin ? `?origin=${encodeURIComponent(origin)}` : ''}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Impossible de générer votre lien commercial.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const copyText = async (text: string, type: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'link') {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      } else {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      }
    } catch {
      // ignore
    }
  };

  const whatsappShareText = data
    ? `Découvrez ShopControl pour gérer votre boutique (caisse POS, stocks, vitrine en ligne et bilans). Créez votre compte avec mon lien officiel (${data.partnerCode}) : ${data.referralUrl}`
    : '';

  return (
    <AppShell allowedRoles={['PARTNER']} hideHero title="Mon lien commercial">
      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data ? null : (
        <div className="mx-auto max-w-4xl space-y-5">
          <PartnerPageHeader
            title="Mon lien & QR Code"
            subtitle="Partagez votre lien personnel pour rattacher des boutiques en ligne."
          />
          <div className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs">
            <div className="grid grid-cols-1 gap-6 sm:gap-8 md:grid-cols-[1fr_240px] md:items-center">
              <div className="space-y-5">
                <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Attribution automatique à vie
                </div>
                <div>
                  <h1 className="text-xl font-bold text-slate-900">
                    Votre lien officiel de recommandation
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    Partagez ce lien par WhatsApp, Facebook ou faites scanner le QR Code au commerçant.
                    Chaque boutique créée via ce lien vous reste attribuée définitivement.
                  </p>
                </div>

                {/* Code */}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Identifiant partenaire
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="rounded-xl bg-slate-100 px-4 py-2.5 font-mono text-base font-bold text-forest-900">
                      {data.partnerCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(data.partnerCode, 'code')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {copiedCode ? (
                        <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                      {copiedCode ? 'Code copié' : 'Copier le code'}
                    </button>
                  </div>
                </div>

                {/* Lien complet */}
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Lien d’inscription commerçant
                  </p>
                  <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                    <input
                      readOnly
                      value={data.referralUrl}
                      aria-label="Votre lien de recommandation"
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(data.referralUrl, 'link')}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-forest-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-forest-800 transition"
                    >
                      {copiedLink ? (
                        <Check className="h-4 w-4 text-limeglow-400" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4 text-limeglow-400" aria-hidden="true" />
                      )}
                      {copiedLink ? 'Lien copié !' : 'Copier le lien'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(whatsappShareText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 transition"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    Partager sur WhatsApp
                  </a>
                  <a
                    href={data.pngDataUrl}
                    download={`ShopControl-Partenaire-${data.partnerCode}.png`}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Télécharger le QR Code
                  </a>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-5 text-center">
                <img
                  src={data.pngDataUrl}
                  alt={`QR Code partenaire ${data.partnerCode}`}
                  className="h-48 w-48 rounded-xl bg-white p-2 shadow-xs"
                />
                <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <QrCode className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  Scan direct inscription
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 flex items-start gap-3 text-xs text-slate-700">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div>
              <p className="font-bold text-slate-900">Règles de protection du programme</p>
              <p className="mt-1">
                Seuls les nouveaux commerçants payants peuvent être rattachés. L’auto-parrainage
                (même e-mail ou numéro de téléphone que votre compte partenaire) et les fausses
                boutiques sont automatiquement bloqués.
              </p>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
