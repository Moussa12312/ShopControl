'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Image as ImageIcon, Printer, Share2, X } from 'lucide-react';
import { formatDateTimeInTimezone, formatXof } from '@shopcontrol/shared';
import { apiFetch, API_BASE_URL } from '@/lib/api-client';
import { useAuth } from '@/components/providers/AuthProvider';
import { renderReceiptToPngBlob } from './receipt-image';

export interface SaleDocumentView {
  id: string;
  documentNumber: string;
  documentType: 'SALE_RECEIPT' | 'CREDIT_NOTE';
  saleId: string;
  refundId?: string | null;
  status: 'VALID' | 'CANCELLED';
  printCount: number;
  isDuplicate: boolean;
  lastPrintedAt: string | null;
  createdAt: string;
  snapshot: Record<string, any>;
}

export function ReceiptModal({
  shopId,
  document,
  onClose,
  onUpdated,
}: {
  shopId: string;
  document: SaleDocumentView;
  onClose: () => void;
  onUpdated?: (doc: SaleDocumentView) => void;
}) {
  const { shops } = useAuth();
  const currentShop = shops.find((s) => s.shopId === shopId);
  const snap = document.snapshot || {};
  const shop = snap.shop || {};
  const cfg = snap.receiptSettings || {};
  const effectiveLogoUrl = shop.logoUrl || currentShop?.logoUrl || null;
  const effectiveShopName = shop.name || currentShop?.shopName || 'BOUTIQUE';
  const effectiveAddress = shop.address || null;
  const effectivePhone = shop.phone || null;
  const [paperWidth, setPaperWidth] = useState<58 | 80>(cfg.paperWidthMm === 58 ? 58 : 80);
  const [printing, setPrinting] = useState(false);
  const [sharingWa, setSharingWa] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [currentDoc, setCurrentDoc] = useState<SaleDocumentView>(document);
  const portalRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isCredit = currentDoc.documentType === 'CREDIT_NOTE';
  const isCancelled = currentDoc.status === 'CANCELLED';
  const showDuplicateBanner = currentDoc.printCount >= 1;

  const triggerSafePrint = async () => {
    const imgs = portalRef.current?.querySelectorAll('img') ?? [];
    await Promise.all(
      Array.from(imgs).map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise<void>((resolve) => {
          const t = window.setTimeout(resolve, 1200);
          img.addEventListener('load', () => {
            window.clearTimeout(t);
            resolve();
          }, { once: true });
          img.addEventListener('error', () => {
            window.clearTimeout(t);
            resolve();
          }, { once: true });
        });
      }),
    );
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    window.print();
  };

  const handlePrint = async () => {
    setPrinting(true);
    try {
      const res = await apiFetch<SaleDocumentView>(
        `/shops/${shopId}/documents/${currentDoc.id}/print`,
        { method: 'POST' },
      );
      setCurrentDoc(res);
      onUpdated?.(res);
    } catch {
      // Hors-ligne ou erreur réseau : on lance tout de même l'impression physique du ticket affiché
    } finally {
      await triggerSafePrint();
      setPrinting(false);
    }
  };

  const handleDownloadPdf = () => {
    window.open(`${API_BASE_URL}/shops/${shopId}/documents/${currentDoc.id}/pdf`, '_blank', 'noopener');
  };

  const buildPngFile = async (): Promise<{ blob: Blob; file: File }> => {
    const blob = await renderReceiptToPngBlob({
      doc: currentDoc,
      paperWidth,
      shopName: effectiveShopName,
      logoUrl: effectiveLogoUrl,
      address: effectiveAddress,
      phone: effectivePhone,
    });
    const file = new File([blob], `${currentDoc.documentNumber}.png`, { type: 'image/png' });
    return { blob, file };
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = filename;
    window.document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleDownloadImage = async () => {
    setSharingWa(true);
    setShareNote(null);
    try {
      const { blob } = await buildPngFile();
      downloadBlob(blob, `${currentDoc.documentNumber}.png`);
      setShareNote(`Photo enregistrée (${currentDoc.documentNumber}.png).`);
    } catch {
      setShareNote('Impossible de générer l’image du ticket.');
    } finally {
      setSharingWa(false);
    }
  };

  const handleWhatsAppShare = async () => {
    setSharingWa(true);
    setShareNote(null);
    try {
      const { blob, file } = await buildPngFile();

      // 1. Mobile / tablette / navigateurs compatibles Web Share API avec fichier photo
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] }) &&
        typeof navigator.share === 'function'
      ) {
        try {
          await navigator.share({
            files: [file],
            title: `${isCredit ? 'Avoir' : 'Ticket'} ${currentDoc.documentNumber}`,
          });
          setShareNote('Photo du ticket partagée.');
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            return;
          }
          // Continue vers presse-papiers + WhatsApp Web si partage natif annulé/non supporté
        }
      }

      // 2. Desktop : copier l'image PNG dans le presse-papiers + télécharger en secours, puis ouvrir WhatsApp
      let copiedToClipboard = false;
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function' &&
        typeof ClipboardItem !== 'undefined'
      ) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          copiedToClipboard = true;
        } catch {
          copiedToClipboard = false;
        }
      }
      if (!copiedToClipboard) {
        downloadBlob(blob, `${currentDoc.documentNumber}.png`);
      }

      const rawPhone = String(snap.client?.phone || '').replace(/[^\d]/g, '');
      const waUrl = rawPhone ? `https://wa.me/${rawPhone}` : 'https://wa.me/';
      window.open(waUrl, '_blank', 'noopener');

      setShareNote(
        copiedToClipboard
          ? 'Photo du ticket copiée ! Collez (Ctrl+V) dans WhatsApp pour envoyer l’image.'
          : `Photo téléchargée (${currentDoc.documentNumber}.png) : joignez-la dans WhatsApp.`,
      );
    } catch {
      setShareNote('Impossible de préparer la photo WhatsApp.');
    } finally {
      setSharingWa(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest-950/70 p-3 backdrop-blur-xs sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Aperçu du justificatif"
    >
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-porcelain-100 shadow-2xl">
        {/* Barre d'actions */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-2.5 sm:px-5 sm:py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="truncate text-xs font-bold text-slate-900 sm:text-sm">
              {isCredit ? 'Avoir' : 'Ticket'} · {currentDoc.documentNumber}
            </span>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold sm:text-xs">
              <button
                type="button"
                onClick={() => setPaperWidth(58)}
                className={`rounded-lg px-2 py-0.5 transition sm:px-2.5 sm:py-1 ${
                  paperWidth === 58 ? 'bg-forest-900 text-white' : 'text-slate-600'
                }`}
              >
                58 mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth(80)}
                className={`rounded-lg px-2 py-0.5 transition sm:px-2.5 sm:py-1 ${
                  paperWidth === 80 ? 'bg-forest-900 text-white' : 'text-slate-600'
                }`}
              >
                80 mm
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleWhatsAppShare}
              disabled={sharingWa}
              title="Envoyer la photo du ticket sur WhatsApp"
              className="sc-btn-ghost px-2.5 py-1.5 text-xs"
            >
              <Share2 className="h-3.5 w-3.5 text-emerald-600" />
              <span className="hidden sm:inline">{sharingWa ? 'Préparation…' : 'WhatsApp'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadImage}
              disabled={sharingWa}
              title="Télécharger la photo PNG du ticket"
              className="sc-btn-ghost px-2.5 py-1.5 text-xs"
            >
              <ImageIcon className="h-3.5 w-3.5 text-sky-700" />
              <span className="hidden sm:inline">Photo</span>
            </button>
            <button type="button" onClick={handleDownloadPdf} className="sc-btn-ghost px-2.5 py-1.5 text-xs">
              <Download className="h-3.5 w-3.5 text-brand-700" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={printing}
              className="sc-btn-primary px-2.5 py-1.5 text-xs sm:px-3"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{currentDoc.printCount >= 1 ? 'Duplicata' : 'Imprimer'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Aperçu thermique centré & imprimable */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div
            className={`sc-printable-area relative mx-auto rounded-2xl border border-slate-200 bg-white p-5 font-mono text-xs text-slate-900 shadow-card ${
              paperWidth === 58 ? 'max-w-[260px]' : 'max-w-[350px]'
            }`}
          >
            {isCancelled ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="-rotate-12 rounded-xl border-4 border-rose-600/80 px-4 py-1 text-2xl font-black tracking-widest text-rose-600/80">
                  ANNULÉ
                </span>
              </div>
            ) : null}

            {/* En-tête Boutique + Logo */}
            <div className="text-center">
              {cfg.showLogo !== false && effectiveLogoUrl ? (
                <div className="mb-2 flex justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={effectiveLogoUrl}
                    alt={effectiveShopName}
                    className="h-14 max-w-[140px] object-contain"
                  />
                </div>
              ) : null}
              <p className="text-sm font-black uppercase tracking-tight text-slate-950">
                {effectiveShopName}
              </p>
              {cfg.slogan ? <p className="text-[10px] italic text-slate-600">{cfg.slogan}</p> : null}
              {cfg.headerText ? <p className="mt-0.5 text-[10px] text-slate-700">{cfg.headerText}</p> : null}
              {effectiveAddress ? <p className="text-[10px] text-slate-600">{effectiveAddress}</p> : null}
              {effectivePhone ? <p className="text-[10px] text-slate-600">Tél : {effectivePhone}</p> : null}
            </div>

            <div className="my-3 border-y border-dashed border-slate-300 py-2 text-center">
              <p className="font-bold uppercase tracking-wider">
                {isCredit ? 'AVOIR / REMBOURSEMENT' : 'TICKET DE CAISSE'}
              </p>
              <p className="text-sm font-black">{currentDoc.documentNumber}</p>
              {showDuplicateBanner ? (
                <span className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-900">
                  ★ DUPLICATA (Impression #{currentDoc.printCount}) ★
                </span>
              ) : null}
              {isCancelled ? (
                <span className="mt-1 block text-[10px] font-black text-rose-700">
                  DOCUMENT ANNULÉ — SANS VALEUR
                </span>
              ) : null}
            </div>

            {/* Métadonnées */}
            <div className="space-y-0.5 text-[11px] text-slate-700">
              <p>Date : {formatDateTimeInTimezone(currentDoc.createdAt)}</p>
              {snap.operatorName ? <p>Opérateur : {snap.operatorName}</p> : null}
              {snap.client?.fullName ? (
                <p>
                  Client : {snap.client.fullName}
                  {snap.client.phone ? ` (${snap.client.phone})` : ''}
                </p>
              ) : null}
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            {/* Corps : Avoir ou Lignes vente */}
            {isCredit ? (
              <div className="space-y-2">
                <p>
                  <span className="text-slate-500">Vente d’origine :</span>{' '}
                  <strong>{snap.originalSaleNumber || '—'}</strong>
                </p>
                <p>
                  <span className="text-slate-500">Motif :</span> {snap.reason || 'Remboursement'}
                </p>
                <p>
                  <span className="text-slate-500">Mode :</span> {snap.paymentMethodCode || 'CASH'}
                </p>
                <div className="mt-3 border-t border-dashed border-slate-400 pt-2 text-right text-sm font-black text-rose-700">
                  REMBOURSÉ : -{formatXof(snap.amountXof || 0)}
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  {(Array.isArray(snap.lines) ? snap.lines : []).map((l: any, idx: number) => (
                    <div key={idx} className="space-y-0.5">
                      <p className="font-bold text-slate-900">{l.productName}</p>
                      <div className="flex justify-between text-[11px] text-slate-600">
                        <span>
                          {l.quantity} × {formatXof(l.unitPriceXof)}
                          {l.discountXof > 0 ? ` (-${formatXof(l.discountXof)})` : ''}
                        </span>
                        <span className="font-bold text-slate-900 tabular">
                          {formatXof(l.lineTotalXof)}
                        </span>
                      </div>
                      {(l.serialNumber || l.warrantyEndsAt) && (
                        <div className="rounded bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-700">
                          {l.serialNumber ? <p>N° Série / IMEI : <strong>{l.serialNumber}</strong></p> : null}
                          {l.warrantyEndsAt ? (
                            <p>
                              Garantie{l.warrantyMonths ? ` (${l.warrantyMonths}m)` : ''} jusqu’au{' '}
                              <strong>{new Date(l.warrantyEndsAt).toLocaleDateString('fr-FR')}</strong>
                            </p>
                          ) : null}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="my-3 border-t border-dashed border-slate-300 pt-2 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span>Sous-total brut</span>
                    <span className="tabular">{formatXof(snap.grossSubtotalXof || 0)}</span>
                  </div>
                  {(snap.discountTotalXof || 0) > 0 ? (
                    <div className="flex justify-between text-emerald-700">
                      <span>Remise</span>
                      <span className="tabular">-{formatXof(snap.discountTotalXof)}</span>
                    </div>
                  ) : null}
                  {(snap.taxTotalXof || 0) > 0 ? (
                    <div className="flex justify-between">
                      <span>Taxes ({snap.taxMode})</span>
                      <span className="tabular">{formatXof(snap.taxTotalXof)}</span>
                    </div>
                  ) : null}
                  {(snap.roundingXof || 0) !== 0 ? (
                    <div className="flex justify-between">
                      <span>Arrondi espèces</span>
                      <span className="tabular">
                        {snap.roundingXof > 0 ? '+' : ''}
                        {formatXof(snap.roundingXof)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-between border-t border-slate-900 pt-1.5 text-sm font-black text-slate-950">
                    <span>TOTAL</span>
                    <span className="tabular">{formatXof(snap.totalXof || 0)}</span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>Payé</span>
                    <span className="tabular">{formatXof(snap.paidAmountXof || 0)}</span>
                  </div>
                  {(snap.dueAmountXof || 0) > 0 ? (
                    <div className="flex justify-between font-bold text-amber-700">
                      <span>Reste dû (Créance)</span>
                      <span className="tabular">{formatXof(snap.dueAmountXof)}</span>
                    </div>
                  ) : null}
                </div>

                {Array.isArray(snap.payments) && snap.payments.length > 0 ? (
                  <div className="mt-2 border-t border-dashed border-slate-200 pt-2 text-[10px] text-slate-600">
                    <p className="font-bold text-slate-700">Règlements :</p>
                    {snap.payments.map((p: any, i: number) => (
                      <p key={i}>
                        • {p.paymentMethodCode} : {formatXof(p.amountXof)}
                        {p.transactionRef ? ` (Réf: ${p.transactionRef})` : ''}
                      </p>
                    ))}
                  </div>
                ) : null}

                {/* Section Programme de Fidélité */}
                {snap.loyalty ? (
                  <div className="mt-2.5 rounded-lg border border-dashed border-violet-300 bg-violet-50/70 p-2 text-center text-[10px] text-violet-950">
                    <p className="font-extrabold uppercase tracking-wide text-violet-900">
                      ★ PROGRAMME FIDÉLITÉ ★
                    </p>
                    <p className="mt-0.5 font-bold">
                      Points gagnés : <span className="text-emerald-700 font-black">+{snap.loyalty.pointsEarned} pts</span>
                      {' · '}
                      Nouveau solde : <span className="text-violet-800 font-black">{snap.loyalty.currentPoints} pts</span>
                    </p>
                    {snap.loyalty.tierName ? (
                      <p className="mt-0.5 text-[9px] font-semibold text-violet-700">
                        Statut : {snap.loyalty.tierName}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}

            {/* Pied de ticket */}
            <div className="mt-4 border-t border-dashed border-slate-300 pt-3 text-center text-[10px] text-slate-600">
              {cfg.footerText ? <p className="font-semibold text-slate-800">{cfg.footerText}</p> : null}
              <p className="mt-1 text-[9px] text-slate-500">
                {cfg.legalNotice || 'Justificatif de vente commercial — ShopControl.'}
              </p>
            </div>
          </div>

          {shareNote ? (
            <p
              role="status"
              className="no-print mx-auto mt-3 max-w-md rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-center text-xs font-semibold text-emerald-900"
            >
              {shareNote}
            </p>
          ) : null}
        </div>
      </div>

      {/* Portail dédié hors modale : garantit une impression physique fidèle sur imprimante thermique 58mm/80mm ou A4 */}
      {mounted && typeof window !== 'undefined'
        ? createPortal(
            <div ref={portalRef} className="sc-print-portal">
              <style media="print">{`@page { size: ${paperWidth}mm auto; margin: 2mm; }`}</style>
              <div
                style={{
                  width: `${paperWidth}mm`,
                  maxWidth: '100%',
                  margin: '0 auto',
                  padding: '2mm',
                  background: '#ffffff',
                  color: '#000000',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                  fontSize: paperWidth === 58 ? '10px' : '11px',
                  lineHeight: 1.35,
                }}
              >
                <div style={{ textAlign: 'center' }}>
                  {cfg.showLogo !== false && effectiveLogoUrl ? (
                    <div style={{ marginBottom: '6px' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={effectiveLogoUrl}
                        alt={effectiveShopName}
                        style={{ maxHeight: '48px', maxWidth: '120px', margin: '0 auto', objectFit: 'contain' }}
                      />
                    </div>
                  ) : null}
                  <div style={{ fontWeight: 900, fontSize: '13px', textTransform: 'uppercase' }}>
                    {effectiveShopName}
                  </div>
                  {cfg.slogan ? <div style={{ fontSize: '9px', fontStyle: 'italic' }}>{cfg.slogan}</div> : null}
                  {cfg.headerText ? <div style={{ fontSize: '9px' }}>{cfg.headerText}</div> : null}
                  {effectiveAddress ? <div style={{ fontSize: '9px' }}>{effectiveAddress}</div> : null}
                  {effectivePhone ? <div style={{ fontSize: '9px' }}>Tél : {effectivePhone}</div> : null}
                </div>

                <div style={{ borderTop: '1px dashed #000', borderBottom: '1px dashed #000', margin: '6px 0', padding: '4px 0', textAlign: 'center' }}>
                  <div style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                    {isCredit ? 'AVOIR / REMBOURSEMENT' : 'TICKET DE CAISSE'}
                  </div>
                  <div style={{ fontWeight: 900, fontSize: '13px' }}>{currentDoc.documentNumber}</div>
                  {showDuplicateBanner ? (
                    <div style={{ fontWeight: 900, fontSize: '9px', marginTop: '2px' }}>
                      ★ DUPLICATA (Impression #{currentDoc.printCount}) ★
                    </div>
                  ) : null}
                  {isCancelled ? (
                    <div style={{ fontWeight: 900, fontSize: '10px', marginTop: '2px' }}>
                      DOCUMENT ANNULÉ — SANS VALEUR
                    </div>
                  ) : null}
                </div>

                <div style={{ fontSize: '10px', marginBottom: '6px' }}>
                  <div>Date : {formatDateTimeInTimezone(currentDoc.createdAt)}</div>
                  {snap.operatorName ? <div>Opérateur : {snap.operatorName}</div> : null}
                  {snap.client?.fullName ? (
                    <div>
                      Client : {snap.client.fullName}
                      {snap.client.phone ? ` (${snap.client.phone})` : ''}
                    </div>
                  ) : null}
                </div>

                <div style={{ borderTop: '1px dashed #000', paddingTop: '5px' }}>
                  {isCredit ? (
                    <div>
                      <div>Vente d’origine : {snap.originalSaleNumber || '—'}</div>
                      <div>Motif : {snap.reason || 'Remboursement'}</div>
                      <div>Mode : {snap.paymentMethodCode || 'CASH'}</div>
                      <div style={{ marginTop: '6px', borderTop: '1px dashed #000', paddingTop: '4px', fontWeight: 900, textAlign: 'right' }}>
                        REMBOURSÉ : -{formatXof(snap.amountXof || 0)}
                      </div>
                    </div>
                  ) : (
                    <>
                      {(Array.isArray(snap.lines) ? snap.lines : []).map((l: any, idx: number) => (
                        <div key={idx} style={{ marginBottom: '4px' }}>
                          <div style={{ fontWeight: 700 }}>{l.productName}</div>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>
                              {l.quantity} × {formatXof(l.unitPriceXof)}
                              {l.discountXof > 0 ? ` (-${formatXof(l.discountXof)})` : ''}
                            </span>
                            <span style={{ fontWeight: 700 }}>{formatXof(l.lineTotalXof)}</span>
                          </div>
                          {l.serialNumber ? <div style={{ fontSize: '9px' }}>N° Série : {l.serialNumber}</div> : null}
                          {l.warrantyEndsAt ? (
                            <div style={{ fontSize: '9px' }}>
                              Garantie jusqu’au {new Date(l.warrantyEndsAt).toLocaleDateString('fr-FR')}
                            </div>
                          ) : null}
                        </div>
                      ))}

                      <div style={{ borderTop: '1px dashed #000', marginTop: '5px', paddingTop: '4px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Sous-total brut</span>
                          <span>{formatXof(snap.grossSubtotalXof || 0)}</span>
                        </div>
                        {(snap.discountTotalXof || 0) > 0 ? (
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Remise</span>
                            <span>-{formatXof(snap.discountTotalXof)}</span>
                          </div>
                        ) : null}
                        {(snap.taxTotalXof || 0) > 0 ? (
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Taxes ({snap.taxMode})</span>
                            <span>{formatXof(snap.taxTotalXof)}</span>
                          </div>
                        ) : null}
                        {(snap.roundingXof || 0) !== 0 ? (
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span>Arrondi</span>
                            <span>
                              {snap.roundingXof > 0 ? '+' : ''}
                              {formatXof(snap.roundingXof)}
                            </span>
                          </div>
                        ) : null}
                        <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #000', marginTop: '3px', paddingTop: '3px', fontWeight: 900, fontSize: '13px' }}>
                          <span>TOTAL</span>
                          <span>{formatXof(snap.totalXof || 0)}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Payé</span>
                          <span>{formatXof(snap.paidAmountXof || 0)}</span>
                        </div>
                        {(snap.dueAmountXof || 0) > 0 ? (
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                            <span>Reste dû</span>
                            <span>{formatXof(snap.dueAmountXof)}</span>
                          </div>
                        ) : null}
                      </div>

                      {Array.isArray(snap.payments) && snap.payments.length > 0 ? (
                        <div style={{ borderTop: '1px dashed #000', marginTop: '5px', paddingTop: '4px', fontSize: '9px' }}>
                          <div style={{ fontWeight: 700 }}>Règlements :</div>
                          {snap.payments.map((p: any, i: number) => (
                            <div key={i}>
                              • {p.paymentMethodCode} : {formatXof(p.amountXof)}
                              {p.transactionRef ? ` (${p.transactionRef})` : ''}
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {snap.loyalty ? (
                        <div style={{ border: '1px dashed #000', marginTop: '5px', padding: '4px', textAlign: 'center', fontSize: '9px' }}>
                          <div style={{ fontWeight: 900 }}>★ PROGRAMME FIDÉLITÉ ★</div>
                          <div>
                            +{snap.loyalty.pointsEarned} pts · Solde : {snap.loyalty.currentPoints} pts
                          </div>
                        </div>
                      ) : null}
                    </>
                  )}
                </div>

                <div style={{ borderTop: '1px dashed #000', marginTop: '6px', paddingTop: '5px', textAlign: 'center', fontSize: '9px' }}>
                  {cfg.footerText ? <div style={{ fontWeight: 700 }}>{cfg.footerText}</div> : null}
                  <div style={{ marginTop: '2px' }}>
                    {cfg.legalNotice || 'Justificatif de vente commercial — ShopControl.'}
                  </div>
                </div>
              </div>
            </div>,
            window.document.body,
          )
        : null}
    </div>
  );
}
