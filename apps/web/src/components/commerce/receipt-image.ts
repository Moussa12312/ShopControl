'use client';

import { formatDateTimeInTimezone, formatXof } from '@shopcontrol/shared';
import type { SaleDocumentView } from './ReceiptModal';

export interface RenderReceiptImageOptions {
  doc: SaleDocumentView;
  paperWidth: 58 | 80;
  shopName: string;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(w).width > maxWidth) {
        let slice = '';
        for (const ch of w) {
          if (ctx.measureText(slice + ch).width > maxWidth && slice) {
            lines.push(slice);
            slice = ch;
          } else {
            slice += ch;
          }
        }
        current = slice;
      } else {
        current = w;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function loadSafeImage(url: string): Promise<HTMLImageElement | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('timeout')), 1800);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve();
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('load_error'));
      };
      img.src = url;
    });
    return img.naturalWidth > 0 ? img : null;
  } catch {
    return null;
  }
}

/**
 * Génère une image PNG haute résolution (2x) du ticket de caisse ou avoir,
 * prête à être partagée en tant que vraie photo sur WhatsApp.
 */
export async function renderReceiptToPngBlob(
  opts: RenderReceiptImageOptions,
): Promise<Blob> {
  const { doc, paperWidth, shopName, logoUrl, address, phone } = opts;
  const snap = doc.snapshot || {};
  const cfg = snap.receiptSettings || {};
  const isCredit = doc.documentType === 'CREDIT_NOTE';
  const isCancelled = doc.status === 'CANCELLED';
  const width = paperWidth === 58 ? 560 : 720;
  const padX = 36;
  const contentW = width - padX * 2;
  const fontMono =
    '"JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

  const logoImg =
    cfg.showLogo !== false && logoUrl ? await loadSafeImage(logoUrl) : null;

  // Passe 1 (mesure) puis passe 2 (rendu) sur la même liste d'opérations
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = width;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) {
    throw new Error('Canvas 2D indisponible.');
  }

  type DrawOp = (ctx: CanvasRenderingContext2D) => void;
  const ops: DrawOp[] = [];
  let y = 36;

  const drawDashed = (gapBefore = 10, gapAfter = 14) => {
    y += gapBefore;
    const lineY = y;
    ops.push((ctx) => {
      ctx.save();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(padX, lineY);
      ctx.lineTo(width - padX, lineY);
      ctx.stroke();
      ctx.restore();
    });
    y += gapAfter;
  };

  const addCenteredText = (
    text: string,
    font: string,
    color = '#0f172a',
    lineHeight = 26,
  ) => {
    mctx.font = font;
    const wrapped = wrapLines(mctx, text, contentW);
    for (const line of wrapped) {
      const drawY = y;
      ops.push((ctx) => {
        ctx.font = font;
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.fillText(line, width / 2, drawY);
      });
      y += lineHeight;
    }
  };

  const addLeftText = (
    text: string,
    font: string,
    color = '#334155',
    lineHeight = 24,
  ) => {
    mctx.font = font;
    const wrapped = wrapLines(mctx, text, contentW);
    for (const line of wrapped) {
      const drawY = y;
      ops.push((ctx) => {
        ctx.font = font;
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.fillText(line, padX, drawY);
      });
      y += lineHeight;
    }
  };

  const addRow = (
    left: string,
    right: string,
    font: string,
    leftColor = '#334155',
    rightColor = '#0f172a',
    lineHeight = 26,
  ) => {
    mctx.font = font;
    const rightW = mctx.measureText(right).width + 18;
    const leftLines = wrapLines(mctx, left, Math.max(120, contentW - rightW));
    const totalRows = Math.max(1, leftLines.length);
    for (let i = 0; i < totalRows; i++) {
      const drawY = y;
      const leftPart = leftLines[i] ?? '';
      const rightPart = i === 0 ? right : '';
      ops.push((ctx) => {
        ctx.font = font;
        ctx.textAlign = 'left';
        ctx.fillStyle = leftColor;
        ctx.fillText(leftPart, padX, drawY);
        if (rightPart) {
          ctx.textAlign = 'right';
          ctx.fillStyle = rightColor;
          ctx.fillText(rightPart, width - padX, drawY);
        }
      });
      y += lineHeight;
    }
  };

  // Logo éventuel
  if (logoImg) {
    const maxH = 76;
    const maxW = 200;
    const ratio = Math.min(maxW / logoImg.naturalWidth, maxH / logoImg.naturalHeight, 1);
    const drawW = Math.round(logoImg.naturalWidth * ratio);
    const drawH = Math.round(logoImg.naturalHeight * ratio);
    const imgY = y;
    ops.push((ctx) => {
      try {
        ctx.drawImage(logoImg, (width - drawW) / 2, imgY, drawW, drawH);
      } catch {
        // ignore
      }
    });
    y += drawH + 18;
  }

  // En-tête boutique
  addCenteredText(shopName.toUpperCase(), `bold 26px ${fontMono}`, '#020617', 32);
  if (cfg.slogan) addCenteredText(cfg.slogan, `italic 18px ${fontMono}`, '#475569', 24);
  if (cfg.headerText) addCenteredText(cfg.headerText, `18px ${fontMono}`, '#334155', 24);
  if (address) addCenteredText(address, `18px ${fontMono}`, '#475569', 24);
  if (phone) addCenteredText(`Tél : ${phone}`, `18px ${fontMono}`, '#475569', 24);

  drawDashed(12, 22);
  addCenteredText(
    isCredit ? 'AVOIR / REMBOURSEMENT' : 'TICKET DE CAISSE',
    `bold 21px ${fontMono}`,
    '#0f172a',
    28,
  );
  addCenteredText(doc.documentNumber, `bold 26px ${fontMono}`, '#020617', 32);
  if (doc.printCount >= 1) {
    addCenteredText(
      `★ DUPLICATA (Impression #${doc.printCount}) ★`,
      `bold 17px ${fontMono}`,
      '#92400e',
      24,
    );
  }
  if (isCancelled) {
    addCenteredText(
      'DOCUMENT ANNULÉ — SANS VALEUR',
      `bold 18px ${fontMono}`,
      '#be123c',
      24,
    );
  }
  drawDashed(8, 18);

  // Métadonnées
  addLeftText(`Date : ${formatDateTimeInTimezone(doc.createdAt)}`, `18px ${fontMono}`, '#334155', 24);
  if (snap.operatorName) {
    addLeftText(`Opérateur : ${snap.operatorName}`, `18px ${fontMono}`, '#334155', 24);
  }
  if (snap.client?.fullName) {
    addLeftText(
      `Client : ${snap.client.fullName}${snap.client.phone ? ` (${snap.client.phone})` : ''}`,
      `18px ${fontMono}`,
      '#334155',
      24,
    );
  }

  drawDashed(10, 18);

  // Corps
  if (isCredit) {
    addLeftText(
      `Vente d'origine : ${snap.originalSaleNumber || '—'}`,
      `bold 19px ${fontMono}`,
      '#0f172a',
      26,
    );
    addLeftText(
      `Motif : ${snap.reason || 'Remboursement'}`,
      `18px ${fontMono}`,
      '#334155',
      25,
    );
    addLeftText(
      `Mode : ${snap.paymentMethodCode || 'CASH'}`,
      `18px ${fontMono}`,
      '#334155',
      25,
    );
    drawDashed(10, 20);
    addRow(
      'REMBOURSÉ',
      `-${formatXof(snap.amountXof || 0)}`,
      `bold 24px ${fontMono}`,
      '#be123c',
      '#be123c',
      32,
    );
  } else {
    const lines = Array.isArray(snap.lines) ? snap.lines : [];
    for (const l of lines) {
      addLeftText(String(l.productName || 'Article'), `bold 20px ${fontMono}`, '#0f172a', 26);
      const discPart = l.discountXof > 0 ? ` (-${formatXof(l.discountXof)})` : '';
      addRow(
        `${l.quantity} x ${formatXof(l.unitPriceXof)}${discPart}`,
        formatXof(l.lineTotalXof),
        `18px ${fontMono}`,
        '#475569',
        '#0f172a',
        26,
      );
      if (l.serialNumber) {
        addLeftText(`N° Série / IMEI : ${l.serialNumber}`, `16px ${fontMono}`, '#475569', 22);
      }
      if (l.warrantyEndsAt) {
        addLeftText(
          `Garantie${l.warrantyMonths ? ` (${l.warrantyMonths}m)` : ''} jusqu'au ${new Date(
            l.warrantyEndsAt,
          ).toLocaleDateString('fr-FR')}`,
          `16px ${fontMono}`,
          '#475569',
          22,
        );
      }
      y += 6;
    }

    drawDashed(6, 18);
    addRow('Sous-total brut', formatXof(snap.grossSubtotalXof || 0), `19px ${fontMono}`);
    if ((snap.discountTotalXof || 0) > 0) {
      addRow(
        'Remise',
        `-${formatXof(snap.discountTotalXof)}`,
        `19px ${fontMono}`,
        '#047857',
        '#047857',
      );
    }
    if ((snap.taxTotalXof || 0) > 0) {
      addRow(`Taxes (${snap.taxMode})`, formatXof(snap.taxTotalXof), `19px ${fontMono}`);
    }
    if ((snap.roundingXof || 0) !== 0) {
      addRow(
        'Arrondi espèces',
        `${snap.roundingXof > 0 ? '+' : ''}${formatXof(snap.roundingXof)}`,
        `19px ${fontMono}`,
      );
    }

    y += 4;
    const lineY = y;
    ops.push((ctx) => {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(padX, lineY);
      ctx.lineTo(width - padX, lineY);
      ctx.stroke();
    });
    y += 26;

    addRow('TOTAL', formatXof(snap.totalXof || 0), `bold 26px ${fontMono}`, '#020617', '#020617', 32);
    addRow('Payé', formatXof(snap.paidAmountXof || 0), `19px ${fontMono}`);
    if ((snap.dueAmountXof || 0) > 0) {
      addRow(
        'Reste dû (Créance)',
        formatXof(snap.dueAmountXof),
        `bold 19px ${fontMono}`,
        '#b45309',
        '#b45309',
      );
    }

    if (Array.isArray(snap.payments) && snap.payments.length > 0) {
      drawDashed(8, 16);
      addLeftText('Règlements :', `bold 17px ${fontMono}`, '#334155', 22);
      for (const p of snap.payments) {
        addLeftText(
          `• ${p.paymentMethodCode} : ${formatXof(p.amountXof)}${
            p.transactionRef ? ` (Réf: ${p.transactionRef})` : ''
          }`,
          `17px ${fontMono}`,
          '#475569',
          22,
        );
      }
    }

    if (snap.loyalty) {
      drawDashed(8, 18);
      addCenteredText('★ PROGRAMME FIDÉLITÉ ★', `bold 18px ${fontMono}`, '#5b21b6', 24);
      addCenteredText(
        `+${snap.loyalty.pointsEarned} pts · Solde : ${snap.loyalty.currentPoints} pts`,
        `bold 18px ${fontMono}`,
        '#4c1d95',
        24,
      );
    }
  }

  drawDashed(12, 20);
  if (cfg.footerText) {
    addCenteredText(cfg.footerText, `bold 18px ${fontMono}`, '#1e293b', 24);
  }
  addCenteredText(
    cfg.legalNotice || 'Justificatif de vente commercial — ShopControl.',
    `16px ${fontMono}`,
    '#64748b',
    22,
  );
  y += 16;

  // Passe 2 : Dessin final haute netteté
  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = width;
  finalCanvas.height = y;
  const ctx = finalCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D indisponible.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, y);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, y - 2);

  for (const op of ops) {
    op(ctx);
  }

  if (isCancelled) {
    ctx.save();
    ctx.translate(width / 2, y / 2);
    ctx.rotate(-0.22);
    ctx.font = `bold 54px ${fontMono}`;
    ctx.fillStyle = 'rgba(225, 29, 72, 0.22)';
    ctx.textAlign = 'center';
    ctx.fillText('ANNULÉ', 0, 0);
    ctx.restore();
  }

  return await new Promise<Blob>((resolve, reject) => {
    finalCanvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Impossible de générer la photo du ticket.'));
      },
      'image/png',
      1,
    );
  });
}
