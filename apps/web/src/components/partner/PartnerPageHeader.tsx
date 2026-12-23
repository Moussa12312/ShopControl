'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export function PartnerPageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5 sm:items-center sm:gap-3 min-w-0">
        <Link
          href="/partner"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-forest-900 shadow-xs hover:bg-emerald-50 transition"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Accueil
        </Link>
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-extrabold text-forest-950 leading-tight truncate">
            {title}
          </h1>
          {subtitle ? (
            <p className="text-xs sm:text-sm text-slate-600 leading-snug">{subtitle}</p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div> : null}
    </div>
  );
}
