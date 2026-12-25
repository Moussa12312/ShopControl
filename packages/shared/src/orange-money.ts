export interface ParsedOrangeMoneyReference {
  normalized: string;
  prefix: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  randomSuffix: string;
  dateIso: string;
  formattedDateFr: string;
  timeStr: string;
  timestampUtc: number;
  ageDays: number;
}

export type OrangeMoneyValidationResult =
  | ({ valid: true } & ParsedOrangeMoneyReference)
  | { valid: false; error: string };

const OM_PART1_REGEX = /^([A-Z]{2})(\d{2})(\d{2})(\d{2})$/;
const OM_PART2_REGEX = /^(\d{2})(\d{2})$/;
const OM_PART3_REGEX = /^[A-Z]\d{5}$/;

const GENERIC_OM_ERROR =
  'Référence Orange Money invalide. Vérifiez l’identifiant reçu par SMS ou copiez-collez la référence exacte et réessayez.';

/**
 * Analyse et valide une référence de transaction Orange Money au format SMS officiel.
 */
export function validateOrangeMoneyReference(
  raw: string,
  referenceNow: Date = new Date(),
): OrangeMoneyValidationResult {
  const normalized = (raw ?? '').trim().toUpperCase();

  if (!normalized) {
    return {
      valid: false,
      error: 'La référence Orange Money est obligatoire. Copiez-collez la référence reçue par SMS.',
    };
  }

  if (/\s/.test(normalized)) {
    return { valid: false, error: GENERIC_OM_ERROR };
  }

  const parts = normalized.split('.');
  if (parts.length !== 3 || parts.some((p) => !p)) {
    return { valid: false, error: GENERIC_OM_ERROR };
  }

  const [part1, part2, part3] = parts;

  const m1 = OM_PART1_REGEX.exec(part1);
  if (!m1) {
    return { valid: false, error: GENERIC_OM_ERROR };
  }

  const [, prefix, yyStr, mmStr, ddStr] = m1;
  const year = 2000 + Number(yyStr);
  const month = Number(mmStr);
  const day = Number(ddStr);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { valid: false, error: GENERIC_OM_ERROR };
  }

  const dateOnlyUtc = Date.UTC(year, month - 1, day);
  const checkDate = new Date(dateOnlyUtc);
  if (
    checkDate.getUTCFullYear() !== year ||
    checkDate.getUTCMonth() !== month - 1 ||
    checkDate.getUTCDate() !== day
  ) {
    return { valid: false, error: GENERIC_OM_ERROR };
  }

  // Tolérance +36h pour absorber les écarts de fuseaux horaires
  if (year < 2024 || dateOnlyUtc > referenceNow.getTime() + 36 * 3_600_000) {
    return { valid: false, error: GENERIC_OM_ERROR };
  }

  const m2 = OM_PART2_REGEX.exec(part2);
  if (!m2) {
    return { valid: false, error: GENERIC_OM_ERROR };
  }

  const hour = Number(m2[1]);
  const minute = Number(m2[2]);
  if (hour > 23 || minute > 59) {
    return { valid: false, error: GENERIC_OM_ERROR };
  }

  if (!OM_PART3_REGEX.test(part3)) {
    return { valid: false, error: GENERIC_OM_ERROR };
  }

  const timestampUtc = Date.UTC(year, month - 1, day, hour, minute);
  const ageDays = Math.max(0, Math.floor((referenceNow.getTime() - timestampUtc) / 86_400_000));

  return {
    valid: true,
    normalized,
    prefix,
    year,
    month,
    day,
    hour,
    minute,
    randomSuffix: part3,
    dateIso: `${year}-${mmStr}-${ddStr}`,
    formattedDateFr: `${ddStr}/${mmStr}/${year}`,
    timeStr: `${m2[1]}:${m2[2]}`,
    timestampUtc,
    ageDays,
  };
}

/**
 * Décode silencieusement une référence Orange Money pour affichage Super Admin / aperçu UI.
 * Retourne `null` si la chaîne ne respecte pas le format structuré.
 */
export function parseOrangeMoneyReference(
  raw: string | null | undefined,
  referenceNow: Date = new Date(),
): ParsedOrangeMoneyReference | null {
  if (!raw) return null;
  const res = validateOrangeMoneyReference(raw, referenceNow);
  if (!res.valid) return null;
  const { valid: _omit, ...parsed } = res;
  return parsed;
}

export const ORANGE_MONEY_AUTO_ACTIVATE_MAX_PAST_MINUTES = 45;
export const ORANGE_MONEY_AUTO_ACTIVATE_MAX_FUTURE_MINUTES = 5;

function getNowWallClockAsUtcMs(now: Date, timeZone: string): number {
  const resolveParts = (tz: string) => {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const parts = fmt.formatToParts(now);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  };

  try {
    return resolveParts(timeZone || 'Africa/Bamako');
  } catch {
    return resolveParts('Africa/Bamako');
  }
}

/**
 * Évalue si une référence Orange Money est suffisamment récente (par défaut -5 min à +45 min)
 * dans le fuseau horaire du marchand pour autoriser une pré-activation automatique.
 */
export function checkOrangeMoneyRecentness(
  parsed: ParsedOrangeMoneyReference,
  options?: {
    now?: Date;
    timeZone?: string;
    maxPastMinutes?: number;
    maxFutureMinutes?: number;
  },
): { isRecent: boolean; diffMinutes: number } {
  const now = options?.now ?? new Date();
  const timeZone = options?.timeZone || 'Africa/Bamako';
  const maxPastMinutes = options?.maxPastMinutes ?? ORANGE_MONEY_AUTO_ACTIVATE_MAX_PAST_MINUTES;
  const maxFutureMinutes =
    options?.maxFutureMinutes ?? ORANGE_MONEY_AUTO_ACTIVATE_MAX_FUTURE_MINUTES;

  const nowWallUtcMs = getNowWallClockAsUtcMs(now, timeZone);
  const diffMinutes = Math.round((nowWallUtcMs - parsed.timestampUtc) / 60_000);
  const isRecent = diffMinutes >= -maxFutureMinutes && diffMinutes <= maxPastMinutes;
  return { isRecent, diffMinutes };
}

const WAVE_REFERENCE_REGEX = /^T(?=[A-Z0-9]*\d)[A-Z0-9]{12,24}$/;

/**
 * Valide une référence de transfert Wave (identifiant aléatoire commençant par T, ex. TXWYXYG6UUKGCR3FB).
 */
export function validateWaveReference(
  raw: string,
): { valid: true; normalized: string } | { valid: false; error: string } {
  const normalized = (raw ?? '').trim().toUpperCase();
  if (!normalized) {
    return {
      valid: false,
      error: 'La référence Wave est obligatoire. Copiez-collez la référence reçue sur Wave.',
    };
  }
  if (/\s/.test(normalized) || !WAVE_REFERENCE_REGEX.test(normalized)) {
    return {
      valid: false,
      error:
        'Référence Wave invalide. Vérifiez l’identifiant reçu sur Wave ou copiez-collez la référence exacte et réessayez.',
    };
  }
  return { valid: true, normalized };
}

/**
 * Valide uniformément la référence d'abonnement selon le moyen choisi (Orange Money ou Wave).
 */
export function validateSubscriptionPaymentReference(
  methodCode: string | null | undefined,
  raw: string,
  referenceNow: Date = new Date(),
): { valid: true; normalized: string } | { valid: false; error: string } {
  const method = (methodCode ?? '').trim().toUpperCase();
  if (method === 'ORANGE_MONEY') {
    const om = validateOrangeMoneyReference(raw, referenceNow);
    return om.valid ? { valid: true, normalized: om.normalized } : { valid: false, error: om.error };
  }
  if (method === 'WAVE') {
    return validateWaveReference(raw);
  }
  return {
    valid: false,
    error: 'Moyen de paiement non supporté : utilisez Orange Money ou Wave.',
  };
}

/**
 * Extrait automatiquement la référence de transaction à l'intérieur d'un SMS complet.
 */
export function extractPaymentReferenceFromSms(
  methodCode: string | null | undefined,
  smsText: string,
  referenceNow: Date = new Date(),
): string | null {
  const text = (smsText ?? '').toUpperCase();
  if (!text.trim()) return null;
  const method = (methodCode ?? '').trim().toUpperCase();

  if (method === 'ORANGE_MONEY') {
    const matches = text.match(/(?<![A-Z0-9])[A-Z]{2}\d{6}\.\d{4}\.[A-Z]\d{5}(?![A-Z0-9])/g) ?? [];
    for (const candidate of matches) {
      const check = validateOrangeMoneyReference(candidate, referenceNow);
      if (check.valid) return check.normalized;
    }
    return null;
  }

  if (method === 'WAVE') {
    const matches = text.match(/(?<![A-Z0-9])T[A-Z0-9]{12,24}(?![A-Z0-9])/g) ?? [];
    for (const candidate of matches) {
      const check = validateWaveReference(candidate);
      if (check.valid) return check.normalized;
    }
    return null;
  }

  return null;
}

/**
 * Extrait le montant envoyé (en FCFA / XOF) depuis un SMS de transaction si identifiable,
 * en ignorant les montants de solde ou de frais.
 */
export function extractAmountXofFromSms(smsText: string): number | null {
  const clean = (smsText ?? '').trim();
  if (!clean) return null;
  const regex = /(\d[\d\s.,\u00a0\u202f]{1,12}\d|\d{3,8})\s*(?:F(?:CFA)?|FCFA|XOF)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(clean)) !== null) {
    const before = clean.slice(Math.max(0, match.index - 24), match.index).toLowerCase();
    if (/(solde|frais|commission|balance|nouveau solde|total frais)/.test(before)) {
      continue;
    }
    const digits = match[1].replace(/[^\d]/g, '');
    const amount = Number(digits);
    if (Number.isFinite(amount) && amount >= 100 && amount <= 50_000_000) {
      return amount;
    }
  }
  return null;
}

function stableShortHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(36).toUpperCase()}${h2.toString(36).toUpperCase()}`.slice(0, 12);
}

export type ResolvedSubscriptionPayment =
  | {
      valid: true;
      normalizedReference: string;
      isExternalPayment: boolean;
      orangeMoney: ParsedOrangeMoneyReference | null;
      smsAmountXof: number | null;
      rawSmsText: string | null;
    }
  | {
      valid: false;
      error: string;
      field: 'reference' | 'sms';
    };

/**
 * Résout et valide le paiement saisi par le commerçant (soit par référence directe,
 * soit par SMS complet collé, soit via paiement externe / kiosque).
 */
export function resolveSubscriptionPaymentInput(input: {
  methodCode: string | null | undefined;
  reference?: string | null;
  rawSms?: string | null;
  isExternalPayment?: boolean;
  referenceNow?: Date;
}): ResolvedSubscriptionPayment {
  const referenceNow = input.referenceNow ?? new Date();
  const method = (input.methodCode ?? '').trim().toUpperCase();
  if (method !== 'ORANGE_MONEY' && method !== 'WAVE') {
    return {
      valid: false,
      error: 'Moyen de paiement non supporté : choisissez Orange Money ou Wave.',
      field: 'reference',
    };
  }

  const refTrim = (input.reference ?? '').trim();
  const smsTrim = (input.rawSms ?? '').trim();
  const isExternal = Boolean(input.isExternalPayment);
  const smsAmountXof = smsTrim ? extractAmountXofFromSms(smsTrim) : null;

  if (!refTrim && !smsTrim) {
    return {
      valid: false,
      error: 'Saisissez la référence de transaction ou collez le SMS complet de paiement.',
      field: 'reference',
    };
  }

  if (isExternal) {
    if (refTrim) {
      if (refTrim.length < 4) {
        return {
          valid: false,
          error: 'Indiquez une référence valide (au moins 4 caractères) ou collez le message reçu.',
          field: 'reference',
        };
      }
      return {
        valid: true,
        normalizedReference: refTrim.toUpperCase().slice(0, 120),
        isExternalPayment: true,
        orangeMoney: null,
        smsAmountXof,
        rawSmsText: smsTrim || null,
      };
    }

    if (smsTrim.length < 6) {
      return {
        valid: false,
        error: 'Collez le message ou reçu complet de votre paiement externe.',
        field: 'sms',
      };
    }
    const maybeRef = extractPaymentReferenceFromSms(method, smsTrim, referenceNow);
    const derivedRef = maybeRef || `EXT-${stableShortHash(smsTrim.toUpperCase().replace(/\s+/g, ' '))}`;
    return {
      valid: true,
      normalizedReference: derivedRef,
      isExternalPayment: true,
      orangeMoney: null,
      smsAmountXof,
      rawSmsText: smsTrim,
    };
  }

  if (refTrim) {
    const check = validateSubscriptionPaymentReference(method, refTrim, referenceNow);
    if (!check.valid) {
      return { valid: false, error: check.error, field: 'reference' };
    }
    const om = method === 'ORANGE_MONEY' ? parseOrangeMoneyReference(check.normalized, referenceNow) : null;
    return {
      valid: true,
      normalizedReference: check.normalized,
      isExternalPayment: false,
      orangeMoney: om,
      smsAmountXof,
      rawSmsText: smsTrim || null,
    };
  }

  const extracted = extractPaymentReferenceFromSms(method, smsTrim, referenceNow);
  if (!extracted) {
    return {
      valid: false,
      error:
        method === 'ORANGE_MONEY'
          ? 'Référence introuvable dans ce message. Vérifiez le SMS collé ou saisissez directement l’ID de transaction.'
          : 'Référence introuvable dans ce message. Vérifiez le reçu collé ou saisissez directement l’ID Wave.',
      field: 'sms',
    };
  }

  const om = method === 'ORANGE_MONEY' ? parseOrangeMoneyReference(extracted, referenceNow) : null;
  return {
    valid: true,
    normalizedReference: extracted,
    isExternalPayment: false,
    orangeMoney: om,
    smsAmountXof,
    rawSmsText: smsTrim,
  };
}



