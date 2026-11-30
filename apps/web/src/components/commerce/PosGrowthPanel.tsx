'use client';

import React, { useEffect, useState } from 'react';
import { Gift, Award, CheckCircle2, Sparkles, X } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api-client';

export interface ClientLoyalty {
  currentPoints: number;
  tier: { name: string; discountPercent: number; badgeColor: string } | null;
}

export interface LoyaltyOverview {
  rule: { isEnabled: boolean };
  rewards: Array<{ id: string; name: string; pointsCost: number; discountType: string; discountValue: number }>;
}

export interface AppliedReward {
  id: string;
  name: string;
  discountType: string;
  discountValue: number;
  discountText: string;
}

interface Props {
  shopId: string;
  clientId: string;
  onTierChange?: (tier: { name: string; discountPercent: number; badgeColor: string } | null) => void;
  onApplyReward?: (reward: AppliedReward) => void;
  appliedReward?: AppliedReward | null;
  onClearReward?: () => void;
}

/**
 * Affiche le solde de points fidélité du client avec application AUTOMATIQUE
 * des remises de paliers VIP et échange direct de récompenses dans le panier POS.
 */
export function PosGrowthPanel({
  shopId,
  clientId,
  onTierChange,
  onApplyReward,
  appliedReward,
  onClearReward,
}: Props) {
  const [loyalty, setLoyalty] = useState<ClientLoyalty | null>(null);
  const [overview, setOverview] = useState<LoyaltyOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [busyRewardId, setBusyRewardId] = useState<string | null>(null);

  useEffect(() => {
    setMsg('');
    if (!clientId) {
      setLoyalty(null);
      onTierChange?.(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      apiFetch<ClientLoyalty>(`/shops/${shopId}/loyalty/clients/${clientId}`, { shopId, requiresOnline: true }),
      apiFetch<LoyaltyOverview>(`/shops/${shopId}/loyalty`, { shopId, requiresOnline: true }),
    ])
      .then(([l, o]) => {
        if (cancelled) return;
        setLoyalty(l);
        setOverview(o);
        if (l?.tier && l.tier.discountPercent > 0) {
          onTierChange?.(l.tier);
        } else {
          onTierChange?.(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoyalty(null);
          onTierChange?.(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shopId, clientId, onTierChange]);

  const redeem = async (reward: LoyaltyOverview['rewards'][0]) => {
    setBusyRewardId(reward.id);
    setMsg('');
    try {
      const r = await apiFetch<{
        rewardName: string;
        discountType: string;
        discountValue: number;
        remainingPoints: number;
      }>(`/shops/${shopId}/loyalty/clients/${clientId}/redeem`, {
        method: 'POST',
        shopId,
        body: { rewardId: reward.id },
        requiresOnline: true,
      });

      const discountText = r.discountType === 'PERCENT' ? `-${r.discountValue}%` : `-${r.discountValue} FCFA`;

      setLoyalty((prev) => (prev ? { ...prev, currentPoints: r.remainingPoints } : prev));

      onApplyReward?.({
        id: reward.id,
        name: r.rewardName,
        discountType: r.discountType,
        discountValue: r.discountValue,
        discountText,
      });

      setMsg(`✓ « ${r.rewardName} » (${discountText}) appliquée au panier ! Solde restant : ${r.remainingPoints} pts.`);
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'Échange impossible.');
    } finally {
      setBusyRewardId(null);
    }
  };

  const showLoyalty = Boolean(clientId && overview?.rule.isEnabled && loyalty);

  if (loading) {
    return (
      <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-2.5 text-xs text-violet-700 animate-pulse flex items-center gap-2">
        <Sparkles className="h-4 w-4 animate-spin" />
        Vérification du compte fidélité...
      </div>
    );
  }

  if (!showLoyalty || !loyalty) return null;

  const affordableRewards = overview?.rewards.filter((r) => r.pointsCost <= loyalty.currentPoints) ?? [];

  return (
    <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50/70 p-3 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-black text-violet-950">
          <Gift className="h-4 w-4 text-violet-600" aria-hidden />
          Fidélité : <span className="font-mono text-sm text-violet-800">{loyalty.currentPoints} pts</span>
        </p>

        {loyalty.tier ? (
          <span
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs"
            style={{ background: loyalty.tier.badgeColor }}
          >
            <Award className="h-3 w-3" />
            {loyalty.tier.name}
            {loyalty.tier.discountPercent > 0 ? ` (${loyalty.tier.discountPercent}%)` : ''}
          </span>
        ) : null}
      </div>

      {loyalty.tier && loyalty.tier.discountPercent > 0 ? (
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          <span>Remise permanente de <strong>{loyalty.tier.discountPercent}%</strong> activée pour ce client VIP.</span>
        </div>
      ) : null}

      {/* Récompense active */}
      {appliedReward ? (
        <div className="flex items-center justify-between rounded-lg bg-emerald-100 border border-emerald-300 px-3 py-1.5 text-xs text-emerald-950 font-bold">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="h-4 w-4 text-emerald-700 shrink-0" />
            <span className="truncate">
              Récompense : {appliedReward.name} ({appliedReward.discountText})
            </span>
          </div>
          {onClearReward ? (
            <button
              type="button"
              onClick={onClearReward}
              title="Retirer la récompense"
              className="ml-2 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-50"
            >
              <X className="h-3 w-3" /> Retirer
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Catalogue de récompenses disponibles */}
      {affordableRewards.length > 0 && !appliedReward ? (
        <div className="space-y-1.5 pt-1">
          <p className="text-[11px] font-bold text-violet-900">Récompenses déblocables immédiatement :</p>
          <div className="flex flex-wrap gap-1.5">
            {affordableRewards.map((r) => {
              const discountLabel = r.discountType === 'PERCENT' ? `-${r.discountValue}%` : `-${r.discountValue} F`;
              return (
                <button
                  key={r.id}
                  type="button"
                  disabled={busyRewardId !== null}
                  onClick={() => void redeem(r)}
                  className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-violet-700 active:scale-98 transition shadow-xs disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" />
                  {r.name} ({discountLabel} · {r.pointsCost} pts)
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {msg ? <p role="status" className="text-xs font-semibold text-violet-900">{msg}</p> : null}
    </div>
  );
}
