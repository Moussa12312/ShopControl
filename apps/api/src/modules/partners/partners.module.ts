import * as crypto from 'crypto';
import * as QRCode from 'qrcode';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import * as argon2 from 'argon2';
import {
  adminManualReferralSchema,
  adminUpdateCommissionSchema,
  calculatePartnerCommissionXof,
  checkOrangeMoneyRecentness,
  checkPartnerWithdrawalEligibility,
  createPartnerDisputeSchema,
  CreatePartnerDisputeInput,
  DEFAULT_DELIVERY_CONFIG,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_RECEIPT_SETTINGS,
  normalizeBusinessProfile,
  normalizeShopType,
  PARTNER_COMMISSION_STATUS_LABELS,
  PARTNER_DEFAULT_HOLD_DAYS,
  PARTNER_DEFAULT_PROCESSING_DELAY,
  PARTNER_MIN_WITHDRAWAL_XOF,
  PartnerAccountStatus,
  PartnerCommissionStatus,
  PartnerEnrollMerchantInput,
  partnerEnrollMerchantSchema,
  PartnerKycStatus,
  PLATFORM_MODULES,
  RegisterPartnerInput,
  RequestPartnerWithdrawalInput,
  requestPartnerWithdrawalSchema,
  resolvePartnerDisputeSchema,
  resolveSubscriptionPaymentInput,
  reviewPartnerKycSchema,
  reviewPartnerWithdrawalSchema,
  SHOP_TYPE_SHORT_LABELS,
  ShopType,
  SUBSCRIPTION_BILLING_CYCLE_LABELS,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_PLAN_LABELS,
  SubscriptionBillingCycle,
  SubscriptionPaymentMethod,
  SubscriptionPlan,
  submitPartnerKycSchema,
  SubmitPartnerKycInput,
  updatePartnerProgramSettingsSchema,
  updatePartnerStatusSchema,
} from '@shopcontrol/shared';
import { CurrentUser, Public, Roles } from '../../common/auth/auth.decorators';
import { AuthenticatedUser, RequestWithAuth } from '../../common/auth/request-context.types';
import { ControlPrismaService } from '../../common/database/control-prisma.service';
import { normalizePrivateUploadUrl } from '../../common/storage/upload-path.util';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { NotificationsService } from '../notifications/notifications.module';
import { ShopsModule } from '../shops/shops.module';
import { ShopsService } from '../shops/shops.service';
import { getEnv } from '../../common/config/env.config';

export interface PartnerRequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
  correlationId?: string | null;
}

const PLAN_FALLBACK_PRICING: Record<
  SubscriptionPlan,
  { monthlyPriceXof: number; yearlyPriceXof: number; directSalePriceXof: number; trialDays: number; maxShops: number; maxAgentsPerShop: number }
> = {
  STARTER: { monthlyPriceXof: 15000, yearlyPriceXof: 150000, directSalePriceXof: 350000, trialDays: 7, maxShops: 1, maxAgentsPerShop: 3 },
  PRO: { monthlyPriceXof: 25000, yearlyPriceXof: 250000, directSalePriceXof: 600000, trialDays: 7, maxShops: 5, maxAgentsPerShop: 10 },
  ENTERPRISE: { monthlyPriceXof: 50000, yearlyPriceXof: 500000, directSalePriceXof: 1200000, trialDays: 7, maxShops: 20, maxAgentsPerShop: 50 },
};

/**
 * Génère un code provisoire numérique aléatoire composé uniquement de chiffres 0–9.
 */
export function generateNumericTemporaryPassword(length = 8): string {
  const safeLen = Math.max(6, Math.min(12, length));
  let out = '';
  for (let i = 0; i < safeLen; i += 1) {
    out += String(crypto.randomInt(0, 10));
  }
  return out;
}

export function normalizePhoneDigits(phone?: string | null): string {
  return (phone || '').replace(/\D+/g, '');
}

function generatePartnerCode(): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `SC-PRT-${suffix}`;
}

function generateReference(prefix: 'COM' | 'RET' | 'PAY-PRT'): string {
  const d = new Date();
  const datePart = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${rand}`;
}

@Injectable()
export class PartnersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PartnersService.name);
  private releaseTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly controlPrisma: ControlPrismaService,
    private readonly shopsService: ShopsService,
    private readonly notificationsService: NotificationsService,
  ) {}

  onModuleInit(): void {
    if (getEnv().NODE_ENV === 'test') return;
    this.releaseTimer = setInterval(() => {
      void this.releaseMaturedPendingCommissions().catch(() => undefined);
    }, 60 * 60_000);
    this.releaseTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.releaseTimer) clearInterval(this.releaseTimer);
  }

  async getOrInitProgramSettings() {
    let settings = await this.controlPrisma.partnerProgramSettings.findUnique({
      where: { id: 'DEFAULT' },
    });
    if (!settings) {
      settings = await this.controlPrisma.partnerProgramSettings.upsert({
        where: { id: 'DEFAULT' },
        update: {},
        create: {
          id: 'DEFAULT',
          commissionRateBps: 2000,
          minWithdrawalXof: PARTNER_MIN_WITHDRAWAL_XOF,
          commissionHoldDays: PARTNER_DEFAULT_HOLD_DAYS,
          processingDelayLabel: PARTNER_DEFAULT_PROCESSING_DELAY,
          isRegistrationOpen: true,
        },
      });
    }
    return settings;
  }

  private async logPartnerAudit(
    txOrPrisma: any,
    params: {
      partnerId?: string | null;
      actorUserId?: string | null;
      actorRole?: string | null;
      action: string;
      entityType: string;
      entityId?: string | null;
      beforeData?: unknown;
      afterData?: unknown;
      reason?: string | null;
      ipAddress?: string | null;
    },
  ) {
    await txOrPrisma.partnerAuditLog.create({
      data: {
        partnerId: params.partnerId ?? null,
        actorUserId: params.actorUserId ?? null,
        actorRole: params.actorRole ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        beforeData: (params.beforeData ?? undefined) as object | undefined,
        afterData: (params.afterData ?? undefined) as object | undefined,
        reason: params.reason ?? null,
        ipAddress: params.ipAddress ?? null,
      },
    });
  }

  /**
   * Recalcule intégralement les soldes du portefeuille partenaire à partir des écritures serveur
   * (commissions et demandes de retrait). Garantit l'absence de dérive ou double-paiement.
   */
  async recomputeWalletTx(tx: any, partnerId: string) {
    const [commissions, withdrawals] = await Promise.all([
      tx.partnerCommission.findMany({
        where: { partnerId },
        orderBy: { createdAt: 'asc' },
      }),
      tx.partnerWithdrawal.findMany({
        where: { partnerId },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    let pendingBalanceXof = 0;
    let totalCreditedAfterPendingXof = 0;
    let lifetimeEarnedXof = 0;

    for (const c of commissions) {
      if (c.status === 'CANCELLED') continue;
      lifetimeEarnedXof += c.commissionXof;
      if (c.status === 'PENDING') {
        pendingBalanceXof += c.commissionXof;
      } else {
        totalCreditedAfterPendingXof += c.commissionXof;
      }
    }

    let withdrawingBalanceXof = 0;
    let paidTotalXof = 0;
    for (const w of withdrawals) {
      if (w.status === 'PENDING' || w.status === 'APPROVED') {
        withdrawingBalanceXof += w.amountXof;
      } else if (w.status === 'PAID') {
        paidTotalXof += w.amountXof;
      }
    }

    const availableBalanceXof = Math.max(
      0,
      totalCreditedAfterPendingXof - withdrawingBalanceXof - paidTotalXof,
    );

    // Synchronisation FIFO des statuts de commissions non annulées / non en attente
    let remPaid = paidTotalXof;
    let remWithdrawing = withdrawingBalanceXof;
    for (const c of commissions) {
      if (c.status === 'CANCELLED' || c.status === 'PENDING') continue;
      let targetStatus: PartnerCommissionStatus = 'AVAILABLE';
      if (remPaid >= c.commissionXof) {
        targetStatus = 'PAID';
        remPaid -= c.commissionXof;
      } else if (remPaid + remWithdrawing > 0) {
        const coveredPaid = remPaid;
        remPaid = 0;
        const neededFromWithdrawing = c.commissionXof - coveredPaid;
        remWithdrawing = Math.max(0, remWithdrawing - neededFromWithdrawing);
        targetStatus = 'WITHDRAWING';
      }
      if (c.status !== targetStatus) {
        await tx.partnerCommission.update({
          where: { id: c.id },
          data: {
            status: targetStatus,
            paidAt: targetStatus === 'PAID' ? c.paidAt ?? new Date() : null,
          },
        });
      }
    }

    return tx.partnerWallet.upsert({
      where: { partnerId },
      update: {
        pendingBalanceXof,
        availableBalanceXof,
        withdrawingBalanceXof,
        paidTotalXof,
        lifetimeEarnedXof,
      },
      create: {
        partnerId,
        pendingBalanceXof,
        availableBalanceXof,
        withdrawingBalanceXof,
        paidTotalXof,
        lifetimeEarnedXof,
      },
    });
  }

  /**
   * Inscription autonome et gratuite d'un partenaire (validation auto + accès immédiat).
   */
  async registerPartner(input: RegisterPartnerInput, meta: PartnerRequestMeta) {
    if (input.websiteHp && input.websiteHp.trim().length > 0) {
      throw new BadRequestException({ code: 'BOT_DETECTED', message: 'Requête invalide.' });
    }

    const settings = await this.getOrInitProgramSettings();
    if (!settings.isRegistrationOpen) {
      throw new ForbiddenException({
        code: 'PARTNER_REGISTRATION_CLOSED',
        message: 'Les inscriptions au programme partenaires sont momentanément fermées.',
      });
    }

    const email = input.email.trim().toLowerCase();
    const phone = input.phone.trim();
    const phoneDigits = normalizePhoneDigits(phone);

    const [dupUser, dupPartnerEmail, existingPartners] = await Promise.all([
      this.controlPrisma.user.findUnique({ where: { email } }),
      this.controlPrisma.partner.findUnique({ where: { email } }),
      this.controlPrisma.partner.findMany({ select: { id: true, phone: true } }),
    ]);

    const dupPhone = existingPartners.some(
      (p) => normalizePhoneDigits(p.phone) === phoneDigits && phoneDigits.length >= 6,
    );

    if (dupUser || dupPartnerEmail || dupPhone) {
      throw new ConflictException({
        code: 'PARTNER_ALREADY_EXISTS',
        message: 'Un compte ou partenaire utilise déjà cette adresse e-mail ou ce numéro de téléphone.',
      });
    }

    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });

    let partnerCode = generatePartnerCode();
    for (let i = 0; i < 6; i += 1) {
      const exists = await this.controlPrisma.partner.findUnique({ where: { partnerCode } });
      if (!exists) break;
      partnerCode = generatePartnerCode();
    }

    const created = await this.controlPrisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          role: 'PARTNER',
          email,
          phone,
          fullName: input.fullName.trim(),
          passwordHash,
          isActive: true,
          mustChangePassword: false,
        },
      });

      const partner = await tx.partner.create({
        data: {
          userId: user.id,
          partnerCode,
          fullName: input.fullName.trim(),
          phone,
          email,
          city: input.city.trim(),
          status: 'ACTIVE',
          kycStatus: 'NOT_SUBMITTED',
        },
      });

      await tx.partnerWallet.create({
        data: { partnerId: partner.id },
      });

      await this.logPartnerAudit(tx, {
        partnerId: partner.id,
        actorUserId: user.id,
        actorRole: 'PARTNER',
        action: 'PARTNER_SELF_REGISTERED',
        entityType: 'Partner',
        entityId: partner.id,
        afterData: { partnerCode, city: partner.city, phone },
        ipAddress: meta.ipAddress ?? null,
      });

      return { user, partner };
    });

    const admins = await this.controlPrisma.user.findMany({
      where: { role: 'SUPER_ADMIN', isActive: true },
      select: { id: true },
    });
    for (const admin of admins) {
      await this.notificationsService.create({
        recipientUserId: admin.id,
        type: 'PLATFORM',
        priority: 'INFO',
        title: `Nouveau partenaire inscrit : ${created.partner.fullName}`,
        message: `Code ${created.partner.partnerCode} · Ville : ${created.partner.city} (${created.partner.phone}).`,
        targetPath: '/admin/partners',
      });
    }

    return created;
  }

  /**
   * Vérification publique d'un code/lien partenaire sur /register.
   */
  async resolvePublicReferralCode(code: string) {
    const clean = code.trim().toUpperCase();
    if (!clean) return { valid: false };
    const partner = await this.controlPrisma.partner.findUnique({
      where: { partnerCode: clean },
      select: { partnerCode: true, fullName: true, city: true, status: true },
    });
    if (!partner || partner.status === 'SUSPENDED') {
      return { valid: false };
    }
    return {
      valid: true,
      partnerCode: partner.partnerCode,
      fullName: partner.fullName,
      city: partner.city,
    };
  }

  /**
   * Attribution automatique et définitive lors d'une auto-inscription commerçant via lien (?ref=).
   * Règles : premier partenaire enregistré gagne, zéro auto-parrainage, jamais écrasé.
   */
  async attributeMerchantFromSelfRegister(params: {
    merchantId: string;
    ownerEmail: string;
    ownerPhone: string;
    referralCode?: string | null;
    meta: PartnerRequestMeta;
  }) {
    const cleanCode = params.referralCode?.trim().toUpperCase();
    if (!cleanCode) return null;

    const existing = await this.controlPrisma.partnerReferral.findUnique({
      where: { merchantId: params.merchantId },
    });
    if (existing) return existing;

    const partner = await this.controlPrisma.partner.findUnique({
      where: { partnerCode: cleanCode },
    });
    if (!partner || partner.status === 'SUSPENDED') {
      return null;
    }

    const ownerPhoneDigits = normalizePhoneDigits(params.ownerPhone);
    const partnerPhoneDigits = normalizePhoneDigits(partner.phone);
    if (
      partner.email.toLowerCase() === params.ownerEmail.trim().toLowerCase() ||
      (ownerPhoneDigits.length >= 6 && ownerPhoneDigits === partnerPhoneDigits)
    ) {
      await this.controlPrisma.partner.update({
        where: { id: partner.id },
        data: {
          fraudFlagsCount: { increment: 1 },
          lastFraudNote: `Auto-parrainage bloqué lors de l'inscription (${params.ownerEmail})`,
        },
      });
      await this.logPartnerAudit(this.controlPrisma, {
        partnerId: partner.id,
        action: 'SELF_REFERRAL_BLOCKED',
        entityType: 'Merchant',
        entityId: params.merchantId,
        reason: 'Tentative d’auto-parrainage via lien ignorée.',
        ipAddress: params.meta.ipAddress ?? null,
      });
      return null;
    }

    const referral = await this.controlPrisma.partnerReferral.create({
      data: {
        partnerId: partner.id,
        merchantId: params.merchantId,
        acquisitionMethod: 'LINK',
        referralCodeUsed: partner.partnerCode,
        status: 'ACTIVE',
        attributionProof: {
          source: 'SELF_REGISTER_LINK',
          referralCodeUsed: partner.partnerCode,
          ownerEmail: params.ownerEmail.trim().toLowerCase(),
          ownerPhone: params.ownerPhone.trim(),
          ipAddress: params.meta.ipAddress ?? null,
          userAgent: params.meta.userAgent ?? null,
          attributedAt: new Date().toISOString(),
        },
        lockedForever: true,
      },
    });

    await this.logPartnerAudit(this.controlPrisma, {
      partnerId: partner.id,
      action: 'REFERRAL_ATTRIBUTED_BY_LINK',
      entityType: 'PartnerReferral',
      entityId: referral.id,
      afterData: { merchantId: params.merchantId, referralCode: partner.partnerCode },
      ipAddress: params.meta.ipAddress ?? null,
    });

    await this.notificationsService.create({
      recipientUserId: partner.userId,
      type: 'PLATFORM',
      priority: 'INFO',
      title: 'Nouveau commerçant inscrit via votre lien !',
      message: `Un commerçant s’est inscrit avec votre lien (${partner.partnerCode}). Dès son paiement confirmé, vos 20 % seront crédités.`,
      targetPath: '/partner/shops',
    });

    return referral;
  }

  private async getPartnerByUserId(userId: string) {
    const partner = await this.controlPrisma.partner.findUnique({
      where: { userId },
      include: { wallet: true },
    });
    if (!partner) {
      throw new NotFoundException({ code: 'PARTNER_NOT_FOUND', message: 'Profil partenaire introuvable.' });
    }
    return partner;
  }

  /**
   * Inscrit un prospect / commerçant depuis l'espace Partenaire (« Inscrire une boutique »).
   * - Génère un code provisoire aléatoire 0–9 avec changement obligatoire à la 1re connexion.
   * - Détecte les doublons avant création pour empêcher de revendiquer un client existant.
   * - NE crée AUCUN paiement ni commission tant que le commerçant n'a pas payé/confirmé.
   */
  async enrollMerchantByPartner(
    actor: AuthenticatedUser,
    input: PartnerEnrollMerchantInput,
    meta: PartnerRequestMeta,
  ) {
    const partner = await this.getPartnerByUserId(actor.userId);
    if (partner.status === 'SUSPENDED') {
      throw new ForbiddenException({
        code: 'PARTNER_SUSPENDED',
        message: 'Votre compte partenaire est suspendu : prospection désactivée.',
      });
    }

    const ownerPhone = input.ownerPhone.trim();
    const ownerPhoneDigits = normalizePhoneDigits(ownerPhone);
    const partnerPhoneDigits = normalizePhoneDigits(partner.phone);
    const providedEmail = input.ownerEmail?.trim().toLowerCase() || '';

    if (
      (providedEmail && providedEmail === partner.email.toLowerCase()) ||
      (ownerPhoneDigits.length >= 6 && ownerPhoneDigits === partnerPhoneDigits)
    ) {
      await this.controlPrisma.partner.update({
        where: { id: partner.id },
        data: {
          fraudFlagsCount: { increment: 1 },
          lastFraudNote: `Auto-inscription détectée (${ownerPhone})`,
        },
      });
      throw new ForbiddenException({
        code: 'SELF_REFERRAL_FORBIDDEN',
        message: 'Vous ne pouvez pas inscrire votre propre numéro ou e-mail comme client.',
      });
    }

    // Détection stricte anti-doublon AVANT création
    if (providedEmail) {
      const dupEmailUser = await this.controlPrisma.user.findUnique({ where: { email: providedEmail } });
      if (dupEmailUser) {
        throw new ConflictException({
          code: 'DUPLICATE_CUSTOMER_EMAIL',
          message: 'Un compte ShopControl existe déjà avec cette adresse e-mail. Un client existant ne peut pas être revendiqué rétroactivement.',
        });
      }
    }

    const existingMerchants = await this.controlPrisma.merchant.findMany({
      select: { id: true, name: true, phone: true, email: true },
    });
    const matchedMerchant = existingMerchants.find(
      (m) =>
        (ownerPhoneDigits.length >= 6 && normalizePhoneDigits(m.phone) === ownerPhoneDigits) ||
        (providedEmail && m.email.toLowerCase() === providedEmail),
    );
    if (matchedMerchant) {
      throw new ConflictException({
        code: 'DUPLICATE_CUSTOMER_PHONE',
        message: `Le commerçant « ${matchedMerchant.name} » (${matchedMerchant.phone}) est déjà enregistré sur ShopControl. En cas de litige, ouvrez une réclamation depuis Mes boutiques.`,
      });
    }

    const loginEmail =
      providedEmail ||
      `boutique.${ownerPhoneDigits.slice(-8) || 'sc'}.${crypto.randomBytes(2).toString('hex')}@client.shopcontrol.local`;

    const tempNumericPassword = generateNumericTemporaryPassword(8);
    const passwordHash = await argon2.hash(tempNumericPassword, { type: argon2.argon2id });

    const planCode: SubscriptionPlan = input.planCode || 'STARTER';
    const fallbackPlan = PLAN_FALLBACK_PRICING[planCode] || PLAN_FALLBACK_PRICING.STARTER;
    const dbPlan = await this.controlPrisma.platformPlanConfig.findUnique({ where: { code: planCode } });
    const monthlyPriceXof = dbPlan?.monthlyPriceXof ?? fallbackPlan.monthlyPriceXof;
    const yearlyPriceXof = dbPlan?.yearlyPriceXof ?? fallbackPlan.yearlyPriceXof;
    const directSalePriceXof = dbPlan?.directSalePriceXof ?? fallbackPlan.directSalePriceXof;
    const trialDays = dbPlan?.trialDays ?? fallbackPlan.trialDays;
    const maxShops = dbPlan?.maxShops ?? fallbackPlan.maxShops;
    const maxAgentsPerShop = dbPlan?.maxAgentsPerShop ?? fallbackPlan.maxAgentsPerShop;

    const billingCycle: SubscriptionBillingCycle = input.billingCycle || 'MONTHLY';
    const estimatedPriceXof =
      billingCycle === 'YEARLY'
        ? yearlyPriceXof
        : billingCycle === 'DIRECT_SALE'
          ? directSalePriceXof
          : monthlyPriceXof;

    const selectedMethod: SubscriptionPaymentMethod = input.subscriptionPaymentMethod || 'ORANGE_MONEY';
    const resolvedPayment = resolveSubscriptionPaymentInput({
      methodCode: selectedMethod,
      reference: input.subscriptionPaymentReference,
      rawSms: input.subscriptionPaymentSms,
      isExternalPayment: input.isExternalPayment,
    });
    if (!resolvedPayment.valid) {
      throw new BadRequestException({
        code:
          selectedMethod === 'ORANGE_MONEY'
            ? 'INVALID_ORANGE_MONEY_REFERENCE'
            : 'INVALID_PAYMENT_REFERENCE',
        message: resolvedPayment.error,
      });
    }
    const paymentRef = resolvedPayment.normalizedReference;
    const omCheck = resolvedPayment.orangeMoney;
    const amountMismatch = Boolean(
      resolvedPayment.smsAmountXof && resolvedPayment.smsAmountXof !== estimatedPriceXof,
    );

    const [dupReq, dupPaid] = await Promise.all([
      this.controlPrisma.subscriptionRenewalRequest.findFirst({
        where: { reference: { equals: paymentRef, mode: 'insensitive' } },
        select: { id: true },
      }),
      this.controlPrisma.platformPayment.findFirst({
        where: { reference: { equals: paymentRef, mode: 'insensitive' } },
        select: { id: true },
      }),
    ]);
    if (dupReq || dupPaid) {
      throw new ConflictException({
        code: 'DUPLICATE_PAYMENT_REFERENCE',
        message: 'Cette référence de transaction a déjà été utilisée.',
      });
    }

    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    const merchantTimeZone = input.defaultTimezone || 'Africa/Bamako';
    const omRecentness =
      !resolvedPayment.isExternalPayment && !amountMismatch && omCheck
        ? checkOrangeMoneyRecentness(omCheck, { now: nowDate, timeZone: merchantTimeZone })
        : null;
    const autoActivate = Boolean(omRecentness?.isRecent);
    const autoPeriodEnd =
      billingCycle === 'DIRECT_SALE'
        ? new Date('2099-12-31T23:59:59.000Z')
        : new Date(nowMs + (billingCycle === 'YEARLY' ? 365 : 30) * 86_400_000);
    const autoGuaranteeEndsAt =
      autoActivate && trialDays > 0 ? new Date(nowMs + Math.max(0, trialDays) * 86_400_000) : null;

    const { merchant, owner, referral, initialPaidPaymentId } = await this.controlPrisma.$transaction(
      async (tx) => {
        const m = await tx.merchant.create({
          data: {
            name: input.shopName.trim(),
            phone: ownerPhone,
            email: loginEmail,
            currency: input.currency || 'XOF',
            defaultTimezone: merchantTimeZone,
            status: autoActivate ? 'ACTIVE' : 'SUSPENDED',
            statusReason: autoActivate
              ? null
              : 'Paiement initial en attente de validation par l’équipe ShopControl.',
          },
        });

        const u = await tx.user.create({
          data: {
            merchantId: m.id,
            role: 'OWNER',
            email: loginEmail,
            phone: ownerPhone,
            fullName: input.ownerFullName.trim(),
            passwordHash,
            mustChangePassword: true,
            isActive: true,
          },
        });

        await tx.merchantSubscription.create({
          data: {
            merchantId: m.id,
            planCode,
            billingCycle,
            priceXof: estimatedPriceXof,
            monthlyPriceXof,
            maxShops,
            maxAgentsPerShop,
            enabledModules: [...PLATFORM_MODULES] as object,
            trialEndsAt: autoGuaranteeEndsAt,
            guaranteeEndsAt: autoGuaranteeEndsAt,
            currentPeriodStart: nowDate,
            currentPeriodEnd: autoActivate ? autoPeriodEnd : nowDate,
            autoSuspendGraceDays: 4,
          },
        });

        await tx.subscriptionRenewalRequest.create({
          data: {
            merchantId: m.id,
            planCode,
            billingCycle,
            amountXof: estimatedPriceXof,
            paymentMethodCode: selectedMethod,
            reference: paymentRef,
            paymentProofText: resolvedPayment.rawSmsText,
            isExternalPayment: resolvedPayment.isExternalPayment,
            status: autoActivate ? 'AUTO_APPROVED' : 'PENDING',
            reviewedAt: autoActivate ? nowDate : null,
            reviewNote: autoActivate
              ? 'Activation automatique (inscription partenaire · réf. Orange Money récente) — SMS à confirmer.'
              : resolvedPayment.isExternalPayment
                ? 'Dépôt kiosque / opérateur externe (inscription partenaire) — validation manuelle requise.'
                : null,
            requestedByUserId: u.id,
          },
        });

        let paidId: string | null = null;
        if (autoActivate) {
          const createdPayment = await tx.platformPayment.create({
            data: {
              merchantId: m.id,
              amountXof: estimatedPriceXof,
              paymentMethodCode: selectedMethod,
              reference: paymentRef,
              periodLabel: `Abonnement ${planCode} (${billingCycle}) jusqu’au ${autoPeriodEnd.toLocaleDateString('fr-FR')}`,
              notes: `Activation automatique Orange Money (inscription partenaire · ${trialDays}j d’essai) — SMS à confirmer`,
              recordedByUserId: u.id,
            },
          });
          paidId = createdPayment.id;
        }

        const ref = await tx.partnerReferral.create({
          data: {
            partnerId: partner.id,
            merchantId: m.id,
            acquisitionMethod: 'PARTNER_FORM',
            referralCodeUsed: partner.partnerCode,
            status: 'ACTIVE',
            prospectCity: input.city.trim(),
            prospectDistrict: input.district.trim(),
            plannedShopsCount: input.plannedShopsCount || 1,
            attributionProof: {
              source: 'PARTNER_FIELD_ENROLLMENT',
              partnerId: partner.id,
              partnerCode: partner.partnerCode,
              ownerFullName: input.ownerFullName.trim(),
              ownerPhone,
              ownerEmailProvided: Boolean(providedEmail),
              city: input.city.trim(),
              district: input.district.trim(),
              plannedShopsCount: input.plannedShopsCount || 1,
              planCode,
              billingCycle,
              paymentMethod: selectedMethod,
              paymentReference: paymentRef,
              ipAddress: meta.ipAddress ?? null,
              attributedAt: new Date().toISOString(),
            },
            lockedForever: true,
          },
        });

        await this.logPartnerAudit(tx, {
          partnerId: partner.id,
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'MERCHANT_ENROLLED_BY_PARTNER',
          entityType: 'PartnerReferral',
          entityId: ref.id,
          afterData: {
            merchantId: m.id,
            shopName: input.shopName.trim(),
            city: input.city.trim(),
            district: input.district.trim(),
            planCode,
            billingCycle,
            paymentMethod: selectedMethod,
            paymentReference: paymentRef,
            autoActivate,
          },
          ipAddress: meta.ipAddress ?? null,
        });

        return { merchant: m, owner: u, referral: ref, initialPaidPaymentId: paidId };
      },
    );

    const shopType: ShopType = normalizeShopType(input.shopType);
    const enabledShopTypes: ShopType[] =
      input.enabledShopTypes && input.enabledShopTypes.length > 0
        ? Array.from(new Set<ShopType>([shopType, ...input.enabledShopTypes]))
        : [shopType];
    const createdShop = await this.shopsService.createShopForMerchant(
      merchant.id,
      {
        name: input.shopName.trim(),
        shopType,
        businessProfile: normalizeBusinessProfile(shopType, { enabledShopTypes }),
        phone: ownerPhone,
        email: loginEmail,
        address: `${input.district.trim()}, ${input.city.trim()}`,
        currency: merchant.currency,
        timezone: merchant.defaultTimezone,
        paymentMethods: DEFAULT_PAYMENT_METHODS,
        receiptSettings: DEFAULT_RECEIPT_SETTINGS,
        deliveryConfig: { ...DEFAULT_DELIVERY_CONFIG, whatsappNumber: ownerPhone },
      },
      { userId: owner.id, role: 'OWNER' },
      meta,
    );

    if (initialPaidPaymentId) {
      await this.creditCommissionForPayment(
        initialPaidPaymentId,
        { planCode, billingCycle },
        meta,
      );
    }

    const admins = await this.controlPrisma.user.findMany({
      where: { role: 'SUPER_ADMIN', isActive: true },
      select: { id: true },
    });
    const omDateNotice = omCheck
      ? autoActivate
        ? ` · Paiement daté du ${omCheck.formattedDateFr} à ${omCheck.timeStr} (écart ${Math.max(0, omRecentness?.diffMinutes ?? 0)} min) — ACTIVÉ AUTO, vérifiez le SMS`
        : ` · Paiement daté du ${omCheck.formattedDateFr} à ${omCheck.timeStr}${omCheck.ageDays > 0 ? ` (il y a ${omCheck.ageDays} j)` : ''} — à vérifier`
      : resolvedPayment.isExternalPayment
        ? ' · Dépôt kiosque / opérateur externe — vérification manuelle'
        : '';
    const mismatchNotice = amountMismatch
      ? ` · ⚠️ Montant SMS (${resolvedPayment.smsAmountXof?.toLocaleString('fr-FR')} F) ≠ offre`
      : '';
    for (const admin of admins) {
      await this.notificationsService.create({
        merchantId: merchant.id,
        recipientUserId: admin.id,
        type: 'PLATFORM',
        priority: amountMismatch || (omCheck && omCheck.ageDays >= 3) ? 'URGENT' : 'WARNING',
        title: autoActivate
          ? `⚡ Activation auto (partenaire ${partner.partnerCode}) : ${input.shopName.trim()}`
          : `Paiement à valider (partenaire ${partner.partnerCode}) : ${input.shopName.trim()}`,
        message: `${partner.fullName} a inscrit « ${input.shopName.trim()} » — ${estimatedPriceXof.toLocaleString('fr-FR')} FCFA (${SUBSCRIPTION_PAYMENT_METHOD_LABELS[selectedMethod]} · réf. ${paymentRef})${omDateNotice}${mismatchNotice}.`,
        targetPath: '/admin/platform',
      });
    }

    return {
      referralId: referral.id,
      merchantId: merchant.id,
      shopId: createdShop.id,
      shopName: createdShop.name,
      shopSlug: createdShop.slug,
      ownerFullName: owner.fullName,
      ownerPhone,
      loginEmail,
      temporaryNumericPassword: tempNumericPassword,
      mustChangePassword: true,
      planCode,
      planLabel: SUBSCRIPTION_PLAN_LABELS[planCode],
      billingCycle,
      billingCycleLabel: SUBSCRIPTION_BILLING_CYCLE_LABELS[billingCycle],
      estimatedAmountXof: estimatedPriceXof,
      potentialCommissionXof: calculatePartnerCommissionXof(estimatedPriceXof),
      autoActivated: autoActivate,
      merchantStatus: autoActivate ? ('ACTIVE' as const) : ('SUSPENDED' as const),
      paymentReference: paymentRef,
    };
  }

  /**
   * Moteur central et idempotent de calcul + crédit de commission (20 %) sur chaque paiement réel.
   * Appelé exclusivement côté serveur lors de la création/validation d'un PlatformPayment.
   */
  async creditCommissionForPayment(
    platformPaymentId: string,
    context?: { planCode?: string | null; billingCycle?: string | null },
    meta?: PartnerRequestMeta,
  ) {
    const payment = await this.controlPrisma.platformPayment.findUnique({
      where: { id: platformPaymentId },
      include: {
        merchant: {
          include: {
            users: { where: { role: 'OWNER' }, select: { id: true, email: true, phone: true } },
            subscription: { select: { planCode: true, billingCycle: true } },
          },
        },
      },
    });
    if (!payment || payment.amountXof <= 0 || payment.isRefundedOrCancelled) {
      return null;
    }

    // Idempotence stricte : une commission unique par paiement encaissé
    const alreadyCredited = await this.controlPrisma.partnerCommission.findUnique({
      where: { platformPaymentId: payment.id },
    });
    if (alreadyCredited) return alreadyCredited;

    const referral = await this.controlPrisma.partnerReferral.findUnique({
      where: { merchantId: payment.merchantId },
      include: { partner: true },
    });
    if (!referral || referral.status !== 'ACTIVE') return null;

    const partner = referral.partner;
    if (!partner || partner.status === 'SUSPENDED') return null;

    // Anti-auto-achat : bloque si le propriétaire du marchand partage les mêmes coordonnées que le partenaire
    const partnerDigits = normalizePhoneDigits(partner.phone);
    const selfOwned = payment.merchant.users.some(
      (u) =>
        u.id === partner.userId ||
        u.email.toLowerCase() === partner.email.toLowerCase() ||
        (partnerDigits.length >= 6 && normalizePhoneDigits(u.phone) === partnerDigits),
    );
    if (selfOwned) {
      await this.logPartnerAudit(this.controlPrisma, {
        partnerId: partner.id,
        action: 'SELF_PURCHASE_COMMISSION_BLOCKED',
        entityType: 'PlatformPayment',
        entityId: payment.id,
        reason: 'Aucune commission sur les propres achats du partenaire.',
      });
      return null;
    }

    const settings = await this.getOrInitProgramSettings();
    const rateBps = settings.commissionRateBps || 2000;
    const commissionXof = calculatePartnerCommissionXof(payment.amountXof, rateBps);
    if (commissionXof <= 0) return null;

    const planCode = context?.planCode ?? payment.merchant.subscription?.planCode ?? null;
    const billingCycle = context?.billingCycle ?? payment.merchant.subscription?.billingCycle ?? null;
    const isDirectSaleOneTime = billingCycle === 'DIRECT_SALE';

    const now = new Date();
    const holdDays = Math.max(0, settings.commissionHoldDays || 0);
    // Option A : holdDays = 0 => directement AVAILABLE dès validation du paiement
    const initialStatus: PartnerCommissionStatus = holdDays === 0 ? 'AVAILABLE' : 'PENDING';
    const availableAt = new Date(now.getTime() + holdDays * 86_400_000);

    try {
      const commission = await this.controlPrisma.$transaction(async (tx) => {
        const created = await tx.partnerCommission.create({
          data: {
            reference: generateReference('COM'),
            partnerId: partner.id,
            referralId: referral.id,
            merchantId: payment.merchantId,
            platformPaymentId: payment.id,
            grossAmountXof: payment.amountXof,
            rateBps,
            commissionXof,
            planCode,
            billingCycle,
            isDirectSaleOneTime,
            status: initialStatus,
            availableAt,
          },
        });

        await this.recomputeWalletTx(tx, partner.id);

        await this.logPartnerAudit(tx, {
          partnerId: partner.id,
          action: 'COMMISSION_CREDITED',
          entityType: 'PartnerCommission',
          entityId: created.id,
          afterData: {
            reference: created.reference,
            merchantId: payment.merchantId,
            grossAmountXof: payment.amountXof,
            commissionXof,
            rateBps,
            status: initialStatus,
            isDirectSaleOneTime,
          },
          ipAddress: meta?.ipAddress ?? null,
        });

        return created;
      });

      await this.notificationsService.create({
        recipientUserId: partner.userId,
        type: 'CASH_FINANCE',
        priority: 'INFO',
        title: `Nouvelle commission : +${commissionXof.toLocaleString('fr-FR')} FCFA`,
        message: `Paiement confirmé pour « ${payment.merchant.name} » (${payment.amountXof.toLocaleString('fr-FR')} FCFA) → ${PARTNER_COMMISSION_STATUS_LABELS[initialStatus]}.`,
        targetPath: '/partner/commissions',
      });

      return commission;
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return this.controlPrisma.partnerCommission.findUnique({
          where: { platformPaymentId: payment.id },
        });
      }
      throw e;
    }
  }

  /**
   * Annule les commissions non versées associées à un PlatformPayment au sein d'une transaction existante.
   */
  async cancelUnpaidCommissionForPaymentInTx(
    tx: any,
    paymentId: string,
    reason: string,
    actor: { userId: string; role: string },
    knownCommission?: { id: string; partnerId: string; status: string } | null,
  ) {
    await tx.platformPayment.update({
      where: { id: paymentId },
      data: { isRefundedOrCancelled: true },
    });

    const com =
      knownCommission ??
      (await tx.partnerCommission.findUnique({
        where: { platformPaymentId: paymentId },
      }));
    if (com && com.status !== 'PAID' && com.status !== 'CANCELLED') {
      await tx.partnerCommission.update({
        where: { id: com.id },
        data: { status: 'CANCELLED', cancelledReason: reason, withdrawalId: null },
      });
      await this.recomputeWalletTx(tx, com.partnerId);
      await this.logPartnerAudit(tx, {
        partnerId: com.partnerId,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'COMMISSION_CANCELLED_PAYMENT_REVERSAL',
        entityType: 'PartnerCommission',
        entityId: com.id,
        reason,
      });
    }
  }

  /**
   * Annule automatiquement les commissions non payées si un paiement client est remboursé/annulé.
   */
  async cancelCommissionForPayment(paymentId: string, reason: string, actor: AuthenticatedUser) {
    const payment = await this.controlPrisma.platformPayment.findUnique({
      where: { id: paymentId },
      include: { partnerCommission: true },
    });
    if (!payment) throw new NotFoundException('Paiement introuvable.');

    await this.controlPrisma.$transaction(async (tx) => {
      await this.cancelUnpaidCommissionForPaymentInTx(
        tx,
        paymentId,
        reason,
        actor,
        payment.partnerCommission,
      );
    });

    return { ok: true };
  }

  /**
   * Libération horaire automatique (uniquement si l'admin règle commissionHoldDays > 0).
   */
  async releaseMaturedPendingCommissions(): Promise<number> {
    const now = new Date();
    const due = await this.controlPrisma.partnerCommission.findMany({
      where: { status: 'PENDING', availableAt: { lte: now } },
      select: { id: true, partnerId: true },
      take: 200,
    });
    if (due.length === 0) return 0;

    const partnerIds = Array.from(new Set(due.map((d) => d.partnerId)));
    await this.controlPrisma.$transaction(async (tx) => {
      await tx.partnerCommission.updateMany({
        where: { id: { in: due.map((d) => d.id) }, status: 'PENDING' },
        data: { status: 'AVAILABLE' },
      });
      for (const pid of partnerIds) {
        await this.recomputeWalletTx(tx, pid);
      }
    });
    this.logger.log(`${due.length} commission(s) partenaire passée(s) de En attente à Disponible.`);
    return due.length;
  }

  // ============================================================================
  // ESPACE PERSONNEL DU PARTENAIRE (CLOISONNÉ STRICTEMENT)
  // ============================================================================

  async getPartnerDashboard(userId: string) {
    const [partner, settings] = await Promise.all([
      this.getPartnerByUserId(userId),
      this.getOrInitProgramSettings(),
    ]);

    const [referralsCount, activeClientsCount, recentCommissions, pendingWithdrawalsCount] =
      await Promise.all([
        this.controlPrisma.partnerReferral.count({
          where: { partnerId: partner.id, status: 'ACTIVE' },
        }),
        this.controlPrisma.partnerReferral.count({
          where: {
            partnerId: partner.id,
            status: 'ACTIVE',
            merchant: { status: 'ACTIVE', platformPayments: { some: { isRefundedOrCancelled: false } } },
          },
        }),
        this.controlPrisma.partnerCommission.findMany({
          where: { partnerId: partner.id },
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { merchant: { select: { name: true } } },
        }),
        this.controlPrisma.partnerWithdrawal.count({
          where: { partnerId: partner.id, status: { in: ['PENDING', 'APPROVED'] } },
        }),
      ]);

    const wallet = partner.wallet ?? (await this.recomputeWalletTx(this.controlPrisma, partner.id));

    return {
      partner: {
        id: partner.id,
        partnerCode: partner.partnerCode,
        fullName: partner.fullName,
        phone: partner.phone,
        email: partner.email,
        city: partner.city,
        status: partner.status as PartnerAccountStatus,
        statusReason: partner.statusReason,
        kycStatus: partner.kycStatus as PartnerKycStatus,
        kycRejectionReason: partner.kycRejectionReason,
        payoutMethodCode: partner.payoutMethodCode,
        payoutAccountName: partner.payoutAccountName,
        payoutAccountNumber: partner.payoutAccountNumber,
        createdAt: partner.createdAt.toISOString(),
      },
      wallet: {
        pendingBalanceXof: wallet.pendingBalanceXof,
        availableBalanceXof: wallet.availableBalanceXof,
        withdrawingBalanceXof: wallet.withdrawingBalanceXof,
        paidTotalXof: wallet.paidTotalXof,
        lifetimeEarnedXof: wallet.lifetimeEarnedXof,
      },
      stats: {
        referralsCount,
        activeClientsCount,
        pendingWithdrawalsCount,
      },
      program: {
        commissionRateBps: settings.commissionRateBps,
        commissionPercent: settings.commissionRateBps / 100,
        minWithdrawalXof: settings.minWithdrawalXof,
        commissionHoldDays: settings.commissionHoldDays,
        processingDelayLabel: settings.processingDelayLabel,
      },
      recentCommissions: recentCommissions.map((c) => ({
        id: c.id,
        reference: c.reference,
        merchantName: c.merchant.name,
        grossAmountXof: c.grossAmountXof,
        commissionXof: c.commissionXof,
        status: c.status,
        planCode: c.planCode,
        billingCycle: c.billingCycle,
        createdAt: c.createdAt.toISOString(),
      })),
    };
  }

  async getPartnerShops(userId: string) {
    const partner = await this.getPartnerByUserId(userId);
    const [referrals, disputes] = await Promise.all([
      this.controlPrisma.partnerReferral.findMany({
        where: { partnerId: partner.id },
        orderBy: { attributedAt: 'desc' },
        include: {
          merchant: {
            select: {
              id: true,
              name: true,
              status: true,
              createdAt: true,
              subscription: {
                select: { planCode: true, billingCycle: true, priceXof: true, currentPeriodEnd: true, trialEndsAt: true },
              },
              shops: { select: { id: true, name: true, slug: true, shopType: true } },
              platformPayments: {
                where: { isRefundedOrCancelled: false },
                select: { amountXof: true, paidAt: true },
              },
            },
          },
          commissions: {
            where: { status: { not: 'CANCELLED' } },
            select: { commissionXof: true, status: true },
          },
        },
      }),
      this.controlPrisma.partnerDispute.findMany({
        where: { partnerId: partner.id },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      partnerCode: partner.partnerCode,
      referrals: referrals.map((r) => ({
        id: r.id,
        merchantId: r.merchantId,
        merchantName: r.merchant.name,
        merchantStatus: r.merchant.status,
        acquisitionMethod: r.acquisitionMethod,
        status: r.status,
        prospectCity: r.prospectCity,
        prospectDistrict: r.prospectDistrict,
        plannedShopsCount: r.plannedShopsCount,
        attributedAt: r.attributedAt.toISOString(),
        shopsCount: r.merchant.shops.length,
        primaryShopName: r.merchant.shops[0]?.name ?? r.merchant.name,
        subscription: r.merchant.subscription
          ? {
              planCode: r.merchant.subscription.planCode,
              billingCycle: r.merchant.subscription.billingCycle,
              priceXof: r.merchant.subscription.priceXof,
              trialEndsAt: r.merchant.subscription.trialEndsAt?.toISOString() ?? null,
              currentPeriodEnd: r.merchant.subscription.currentPeriodEnd.toISOString(),
            }
          : null,
        totalClientPaidXof: r.merchant.platformPayments.reduce((s, p) => s + p.amountXof, 0),
        paymentsCount: r.merchant.platformPayments.length,
        totalCommissionXof: r.commissions.reduce((s, c) => s + c.commissionXof, 0),
      })),
      disputes: disputes.map((d) => ({
        ...d,
        resolvedAt: d.resolvedAt?.toISOString() ?? null,
        createdAt: d.createdAt.toISOString(),
      })),
    };
  }

  async getPartnerCommissions(userId: string, status?: string) {
    const partner = await this.getPartnerByUserId(userId);
    const items = await this.controlPrisma.partnerCommission.findMany({
      where: { partnerId: partner.id, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { merchant: { select: { name: true } } },
    });
    return items.map((c) => ({
      id: c.id,
      reference: c.reference,
      merchantName: c.merchant.name,
      grossAmountXof: c.grossAmountXof,
      rateBps: c.rateBps,
      commissionXof: c.commissionXof,
      planCode: c.planCode,
      billingCycle: c.billingCycle,
      isDirectSaleOneTime: c.isDirectSaleOneTime,
      status: c.status,
      availableAt: c.availableAt.toISOString(),
      paidAt: c.paidAt?.toISOString() ?? null,
      cancelledReason: c.cancelledReason,
      createdAt: c.createdAt.toISOString(),
    }));
  }

  async submitKyc(actor: AuthenticatedUser, input: SubmitPartnerKycInput, meta: PartnerRequestMeta) {
    const partner = await this.getPartnerByUserId(actor.userId);
    if (partner.status === 'SUSPENDED') {
      throw new ForbiddenException('Compte suspendu.');
    }

    const idNumber = input.idNumber?.trim() || null;
    const idDocumentUrl = input.idDocumentUrl?.trim() || null;
    const idBackUrl = input.idBackUrl?.trim() || null;
    const hasIdentityDoc = Boolean(idNumber || idDocumentUrl);

    const updated = await this.controlPrisma.partner.update({
      where: { id: partner.id },
      data: {
        kycStatus: hasIdentityDoc ? 'PENDING' : partner.kycStatus,
        kycIdType: hasIdentityDoc ? (input.idType ?? partner.kycIdType) : partner.kycIdType,
        kycIdNumber: idNumber ?? partner.kycIdNumber,
        kycDocumentUrl: idDocumentUrl ?? partner.kycDocumentUrl,
        kycBackUrl: idBackUrl ?? partner.kycBackUrl,
        kycSubmittedAt: hasIdentityDoc ? new Date() : partner.kycSubmittedAt,
        kycRejectionReason: hasIdentityDoc ? null : partner.kycRejectionReason,
        payoutMethodCode: input.payoutMethodCode,
        payoutAccountName: input.payoutAccountName.trim(),
        payoutAccountNumber: input.payoutAccountNumber.trim(),
      },
    });

    await this.logPartnerAudit(this.controlPrisma, {
      partnerId: partner.id,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: hasIdentityDoc ? 'PARTNER_KYC_SUBMITTED' : 'PARTNER_PAYOUT_UPDATED',
      entityType: 'Partner',
      entityId: partner.id,
      afterData: {
        hasIdentityDoc,
        idType: input.idType ?? null,
        payoutMethodCode: input.payoutMethodCode,
        payoutAccountName: input.payoutAccountName,
      },
      ipAddress: meta.ipAddress ?? null,
    });

    if (hasIdentityDoc) {
      const admins = await this.controlPrisma.user.findMany({
        where: { role: 'SUPER_ADMIN', isActive: true },
        select: { id: true },
      });
      for (const admin of admins) {
        await this.notificationsService.create({
          recipientUserId: admin.id,
          type: 'PLATFORM',
          priority: 'INFO',
          title: `Pièce facultative ajoutée par partenaire (${partner.partnerCode})`,
          message: `${partner.fullName} a ajouté un document facultatif (${input.idType || 'Pièce'}).`,
          targetPath: '/admin/partners',
        });
      }
    }

    return { ok: true, kycStatus: updated.kycStatus };
  }

  async getPartnerWithdrawalsOverview(userId: string) {
    const [partner, settings] = await Promise.all([
      this.getPartnerByUserId(userId),
      this.getOrInitProgramSettings(),
    ]);
    const wallet = partner.wallet ?? (await this.recomputeWalletTx(this.controlPrisma, partner.id));
    const [withdrawals, payments] = await Promise.all([
      this.controlPrisma.partnerWithdrawal.findMany({
        where: { partnerId: partner.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { payment: true },
      }),
      this.controlPrisma.partnerPayment.findMany({
        where: { partnerId: partner.id },
        orderBy: { paidAt: 'desc' },
        take: 100,
      }),
    ]);

    return {
      partner: {
        id: partner.id,
        fullName: partner.fullName,
        status: partner.status,
        kycStatus: partner.kycStatus,
        kycIdType: partner.kycIdType,
        kycIdNumber: partner.kycIdNumber,
        kycDocumentUrl: normalizePrivateUploadUrl(partner.kycDocumentUrl),
        kycBackUrl: normalizePrivateUploadUrl(partner.kycBackUrl),
        kycRejectionReason: partner.kycRejectionReason,
        payoutMethodCode: partner.payoutMethodCode,
        payoutAccountName: partner.payoutAccountName,
        payoutAccountNumber: partner.payoutAccountNumber,
      },
      wallet,
      program: {
        minWithdrawalXof: settings.minWithdrawalXof,
        processingDelayLabel: settings.processingDelayLabel,
      },
      withdrawals: withdrawals.map((w) => ({
        ...w,
        reviewedAt: w.reviewedAt?.toISOString() ?? null,
        paidAt: w.paidAt?.toISOString() ?? null,
        createdAt: w.createdAt.toISOString(),
        payment: w.payment ? { ...w.payment, paidAt: w.payment.paidAt.toISOString(), createdAt: w.payment.createdAt.toISOString() } : null,
      })),
      payments: payments.map((p) => ({
        ...p,
        paidAt: p.paidAt.toISOString(),
        createdAt: p.createdAt.toISOString(),
      })),
    };
  }

  async requestWithdrawal(
    actor: AuthenticatedUser,
    input: RequestPartnerWithdrawalInput,
    meta: PartnerRequestMeta,
  ) {
    const partnerBase = await this.getPartnerByUserId(actor.userId);
    const settings = await this.getOrInitProgramSettings();

    const withdrawal = await this.controlPrisma.$transaction(async (tx) => {
      // Verrou pessimiste sur la ligne partenaire pour éviter toute course sur le solde
      await tx.$queryRaw`SELECT id FROM "partners" WHERE id = ${partnerBase.id}::uuid FOR UPDATE`;

      const partner = await tx.partner.findUniqueOrThrow({ where: { id: partnerBase.id } });
      const wallet = await this.recomputeWalletTx(tx, partner.id);

      const check = checkPartnerWithdrawalEligibility({
        partnerStatus: partner.status as PartnerAccountStatus,
        kycStatus: partner.kycStatus as PartnerKycStatus,
        availableBalanceXof: wallet.availableBalanceXof,
        requestedAmountXof: input.amountXof,
        minWithdrawalXof: settings.minWithdrawalXof,
      });
      if (!check.eligible) {
        throw new BadRequestException({ code: 'WITHDRAWAL_NOT_ELIGIBLE', message: check.reason });
      }

      const created = await tx.partnerWithdrawal.create({
        data: {
          reference: generateReference('RET'),
          partnerId: partner.id,
          amountXof: input.amountXof,
          paymentMethodCode: input.paymentMethodCode,
          accountName: input.accountName.trim(),
          accountNumber: input.accountNumber.trim(),
          status: 'PENDING',
          partnerNote: input.partnerNote?.trim() || null,
        },
      });

      await this.recomputeWalletTx(tx, partner.id);

      await this.logPartnerAudit(tx, {
        partnerId: partner.id,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'WITHDRAWAL_REQUESTED',
        entityType: 'PartnerWithdrawal',
        entityId: created.id,
        afterData: {
          reference: created.reference,
          amountXof: created.amountXof,
          paymentMethodCode: created.paymentMethodCode,
          accountNumber: created.accountNumber,
        },
        ipAddress: meta.ipAddress ?? null,
      });

      return created;
    });

    const admins = await this.controlPrisma.user.findMany({
      where: { role: 'SUPER_ADMIN', isActive: true },
      select: { id: true },
    });
    for (const admin of admins) {
      await this.notificationsService.create({
        recipientUserId: admin.id,
        type: 'CASH_FINANCE',
        priority: 'WARNING',
        title: `Demande de retrait partenaire : ${withdrawal.amountXof.toLocaleString('fr-FR')} FCFA`,
        message: `${partnerBase.fullName} (${partnerBase.partnerCode}) — ${withdrawal.paymentMethodCode} (${withdrawal.accountNumber}), réf. ${withdrawal.reference}.`,
        targetPath: '/admin/partners',
      });
    }

    return { ...withdrawal, createdAt: withdrawal.createdAt.toISOString() };
  }

  async createDispute(actor: AuthenticatedUser, input: CreatePartnerDisputeInput, meta: PartnerRequestMeta) {
    const partner = await this.getPartnerByUserId(actor.userId);
    const created = await this.controlPrisma.partnerDispute.create({
      data: {
        partnerId: partner.id,
        merchantId: input.merchantId ?? null,
        merchantPhoneOrName: input.merchantPhoneOrName.trim(),
        reason: input.reason.trim(),
        evidenceNote: input.evidenceNote?.trim() || null,
        status: 'OPEN',
      },
    });

    await this.logPartnerAudit(this.controlPrisma, {
      partnerId: partner.id,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PARTNER_DISPUTE_OPENED',
      entityType: 'PartnerDispute',
      entityId: created.id,
      afterData: { merchantPhoneOrName: created.merchantPhoneOrName },
      ipAddress: meta.ipAddress ?? null,
    });

    return { ...created, createdAt: created.createdAt.toISOString() };
  }

  // ============================================================================
  // ESPACE ADMINISTRATEUR CENTRALISÉ (GESTION DES PARTENAIRES)
  // ============================================================================

  async adminGetOverview() {
    const [
      settings,
      partnersTotal,
      partnersActive,
      partnersSuspended,
      pendingKycCount,
      referralsTotal,
      walletAgg,
      pendingWithdrawalsAgg,
      openDisputesCount,
    ] = await Promise.all([
      this.getOrInitProgramSettings(),
      this.controlPrisma.partner.count(),
      this.controlPrisma.partner.count({ where: { status: 'ACTIVE' } }),
      this.controlPrisma.partner.count({ where: { status: 'SUSPENDED' } }),
      this.controlPrisma.partner.count({ where: { kycStatus: 'PENDING' } }),
      this.controlPrisma.partnerReferral.count({ where: { status: 'ACTIVE' } }),
      this.controlPrisma.partnerWallet.aggregate({
        _sum: {
          pendingBalanceXof: true,
          availableBalanceXof: true,
          withdrawingBalanceXof: true,
          paidTotalXof: true,
          lifetimeEarnedXof: true,
        },
      }),
      this.controlPrisma.partnerWithdrawal.aggregate({
        where: { status: { in: ['PENDING', 'APPROVED'] } },
        _count: { id: true },
        _sum: { amountXof: true },
      }),
      this.controlPrisma.partnerDispute.count({
        where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } },
      }),
    ]);

    return {
      settings,
      kpis: {
        partnersTotal,
        partnersActive,
        partnersSuspended,
        pendingKycCount,
        referralsTotal,
        commissionsPendingXof: walletAgg._sum.pendingBalanceXof ?? 0,
        commissionsAvailableXof: walletAgg._sum.availableBalanceXof ?? 0,
        commissionsDueXof:
          (walletAgg._sum.availableBalanceXof ?? 0) + (walletAgg._sum.withdrawingBalanceXof ?? 0),
        pendingWithdrawalsCount: pendingWithdrawalsAgg._count.id ?? 0,
        pendingWithdrawalsAmountXof: pendingWithdrawalsAgg._sum.amountXof ?? 0,
        totalPaidXof: walletAgg._sum.paidTotalXof ?? 0,
        lifetimeEarnedXof: walletAgg._sum.lifetimeEarnedXof ?? 0,
        openDisputesCount,
      },
    };
  }

  async adminListPartners(filters: { status?: string; kycStatus?: string; search?: string }) {
    const where: Record<string, unknown> = {};
    if (filters.status) where.status = filters.status;
    if (filters.kycStatus) where.kycStatus = filters.kycStatus;
    if (filters.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { fullName: { contains: q, mode: 'insensitive' } },
        { partnerCode: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { city: { contains: q, mode: 'insensitive' } },
      ];
    }

    const partners = await this.controlPrisma.partner.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        wallet: true,
        _count: { select: { referrals: true, commissions: true, withdrawals: true } },
      },
    });

    return partners.map((p) => ({
      ...p,
      kycSubmittedAt: p.kycSubmittedAt?.toISOString() ?? null,
      kycReviewedAt: p.kycReviewedAt?.toISOString() ?? null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));
  }

  async adminGetPartnerDetail(partnerId: string) {
    const partner = await this.controlPrisma.partner.findUnique({
      where: { id: partnerId },
      include: {
        wallet: true,
        referrals: {
          orderBy: { attributedAt: 'desc' },
          include: {
            merchant: {
              select: {
                id: true,
                name: true,
                phone: true,
                email: true,
                status: true,
                subscription: { select: { planCode: true, billingCycle: true, priceXof: true } },
                platformPayments: { where: { isRefundedOrCancelled: false }, select: { amountXof: true } },
              },
            },
          },
        },
        commissions: {
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: { merchant: { select: { name: true } } },
        },
        withdrawals: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: { payment: true },
        },
        auditLogs: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    });
    if (!partner) throw new NotFoundException('Partenaire introuvable.');
    return {
      ...partner,
      kycDocumentUrl: normalizePrivateUploadUrl(partner.kycDocumentUrl),
      kycBackUrl: normalizePrivateUploadUrl(partner.kycBackUrl),
    };
  }

  async adminUpdatePartnerStatus(
    partnerId: string,
    status: PartnerAccountStatus,
    reason: string,
    actor: AuthenticatedUser,
    meta: PartnerRequestMeta,
  ) {
    const partner = await this.controlPrisma.partner.findUnique({ where: { id: partnerId } });
    if (!partner) throw new NotFoundException('Partenaire introuvable.');

    await this.controlPrisma.$transaction(async (tx) => {
      await tx.partner.update({
        where: { id: partnerId },
        data: { status, statusReason: reason },
      });
      await tx.user.update({
        where: { id: partner.userId },
        data: { isActive: status !== 'SUSPENDED' },
      });
      if (status === 'SUSPENDED') {
        await tx.userSession.updateMany({
          where: { userId: partner.userId, revokedAt: null },
          data: { revokedAt: new Date(), revokedByUserId: actor.userId },
        });
      }
      await this.logPartnerAudit(tx, {
        partnerId,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'PARTNER_STATUS_CHANGED',
        entityType: 'Partner',
        entityId: partnerId,
        beforeData: { status: partner.status },
        afterData: { status },
        reason,
        ipAddress: meta.ipAddress ?? null,
      });
    });

    await this.notificationsService.create({
      recipientUserId: partner.userId,
      type: 'SECURITY',
      priority: status === 'SUSPENDED' ? 'URGENT' : 'WARNING',
      title: `Statut du compte partenaire : ${status}`,
      message: reason,
      targetPath: '/partner',
    });

    return { ok: true, status };
  }

  async adminReviewKyc(
    partnerId: string,
    decision: 'VERIFIED' | 'REJECTED',
    reason: string | undefined,
    actor: AuthenticatedUser,
    meta: PartnerRequestMeta,
  ) {
    const partner = await this.controlPrisma.partner.findUnique({ where: { id: partnerId } });
    if (!partner) throw new NotFoundException('Partenaire introuvable.');
    if (decision === 'REJECTED' && (!reason || reason.trim().length < 4)) {
      throw new BadRequestException('Un motif est obligatoire pour refuser une pièce d’identité.');
    }

    await this.controlPrisma.partner.update({
      where: { id: partnerId },
      data: {
        kycStatus: decision,
        kycReviewedAt: new Date(),
        kycReviewedByUserId: actor.userId,
        kycRejectionReason: decision === 'REJECTED' ? reason?.trim() || null : null,
      },
    });

    await this.logPartnerAudit(this.controlPrisma, {
      partnerId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: decision === 'VERIFIED' ? 'PARTNER_KYC_VERIFIED' : 'PARTNER_KYC_REJECTED',
      entityType: 'Partner',
      entityId: partnerId,
      reason: reason ?? null,
      ipAddress: meta.ipAddress ?? null,
    });

    await this.notificationsService.create({
      recipientUserId: partner.userId,
      type: 'PLATFORM',
      priority: decision === 'VERIFIED' ? 'INFO' : 'WARNING',
      title: decision === 'VERIFIED' ? 'Identité partenaire vérifiée ✅' : 'Pièce d’identité refusée',
      message:
        decision === 'VERIFIED'
          ? 'Votre identité est validée. Vous pouvez demander vos retraits dès 10 000 FCFA disponibles.'
          : `Motif : ${reason}. Veuillez soumettre un document lisible.`,
      targetPath: '/partner/withdrawals',
    });

    return { ok: true, kycStatus: decision };
  }

  async adminListReferrals() {
    const items = await this.controlPrisma.partnerReferral.findMany({
      orderBy: { attributedAt: 'desc' },
      take: 200,
      include: {
        partner: { select: { id: true, partnerCode: true, fullName: true, phone: true } },
        merchant: {
          select: {
            id: true,
            name: true,
            phone: true,
            status: true,
            subscription: { select: { planCode: true, billingCycle: true, priceXof: true } },
            platformPayments: { where: { isRefundedOrCancelled: false }, select: { amountXof: true } },
          },
        },
        commissions: { where: { status: { not: 'CANCELLED' } }, select: { commissionXof: true } },
      },
    });
    return items.map((r) => ({
      ...r,
      attributedAt: r.attributedAt.toISOString(),
      totalPaidXof: r.merchant.platformPayments.reduce((s, p) => s + p.amountXof, 0),
      totalCommissionXof: r.commissions.reduce((s, c) => s + c.commissionXof, 0),
    }));
  }

  async adminManualAttribution(
    input: { merchantId: string; partnerCode: string; reason: string },
    actor: AuthenticatedUser,
    meta: PartnerRequestMeta,
  ) {
    const cleanCode = input.partnerCode.trim().toUpperCase();
    const [merchant, partner, existing] = await Promise.all([
      this.controlPrisma.merchant.findUnique({ where: { id: input.merchantId } }),
      this.controlPrisma.partner.findUnique({ where: { partnerCode: cleanCode } }),
      this.controlPrisma.partnerReferral.findUnique({ where: { merchantId: input.merchantId } }),
    ]);

    if (!merchant) throw new NotFoundException('Marchand introuvable.');
    if (!partner) throw new NotFoundException('Code partenaire introuvable.');

    const saved = await this.controlPrisma.$transaction(async (tx) => {
      if (existing) {
        const updated = await tx.partnerReferral.update({
          where: { id: existing.id },
          data: {
            partnerId: partner.id,
            referralCodeUsed: partner.partnerCode,
            status: 'ACTIVE',
            attributionProof: {
              ...(typeof existing.attributionProof === 'object' && existing.attributionProof ? existing.attributionProof : {}),
              reassignedByAdminUserId: actor.userId,
              reassignedAt: new Date().toISOString(),
              reassignmentReason: input.reason,
              previousPartnerId: existing.partnerId,
            },
          },
        });
        await this.logPartnerAudit(tx, {
          partnerId: partner.id,
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'REFERRAL_REASSIGNED_BY_ADMIN',
          entityType: 'PartnerReferral',
          entityId: updated.id,
          beforeData: { previousPartnerId: existing.partnerId },
          afterData: { partnerId: partner.id, merchantId: merchant.id },
          reason: input.reason,
          ipAddress: meta.ipAddress ?? null,
        });
        return updated;
      }

      const created = await tx.partnerReferral.create({
        data: {
          partnerId: partner.id,
          merchantId: merchant.id,
          acquisitionMethod: 'ADMIN_MANUAL',
          referralCodeUsed: partner.partnerCode,
          status: 'ACTIVE',
          attributionProof: {
            source: 'ADMIN_MANUAL_ATTRIBUTION',
            adminUserId: actor.userId,
            reason: input.reason,
            attributedAt: new Date().toISOString(),
          },
          lockedForever: true,
        },
      });
      await this.logPartnerAudit(tx, {
        partnerId: partner.id,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'REFERRAL_ATTRIBUTED_BY_ADMIN',
        entityType: 'PartnerReferral',
        entityId: created.id,
        afterData: { partnerId: partner.id, merchantId: merchant.id },
        reason: input.reason,
        ipAddress: meta.ipAddress ?? null,
      });
      return created;
    });

    return saved;
  }

  async adminListCommissions(status?: string) {
    const items = await this.controlPrisma.partnerCommission.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 250,
      include: {
        partner: { select: { id: true, partnerCode: true, fullName: true } },
        merchant: { select: { id: true, name: true } },
      },
    });
    return items.map((c) => ({
      ...c,
      availableAt: c.availableAt.toISOString(),
      paidAt: c.paidAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  }

  async adminUpdateCommissionStatus(
    commissionId: string,
    status: 'PENDING' | 'AVAILABLE' | 'CANCELLED',
    reason: string,
    actor: AuthenticatedUser,
    meta: PartnerRequestMeta,
  ) {
    const com = await this.controlPrisma.partnerCommission.findUnique({ where: { id: commissionId } });
    if (!com) throw new NotFoundException('Commission introuvable.');
    if (com.status === 'PAID') {
      throw new ConflictException('Une commission déjà payée ne peut pas être modifiée.');
    }

    await this.controlPrisma.$transaction(async (tx) => {
      await tx.partnerCommission.update({
        where: { id: commissionId },
        data: {
          status,
          cancelledReason: status === 'CANCELLED' ? reason : null,
          availableAt: status === 'AVAILABLE' ? new Date() : com.availableAt,
        },
      });
      await this.recomputeWalletTx(tx, com.partnerId);
      await this.logPartnerAudit(tx, {
        partnerId: com.partnerId,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'COMMISSION_STATUS_UPDATED_BY_ADMIN',
        entityType: 'PartnerCommission',
        entityId: com.id,
        beforeData: { status: com.status },
        afterData: { status },
        reason,
        ipAddress: meta.ipAddress ?? null,
      });
    });

    return { ok: true, status };
  }

  async adminListWithdrawals(status?: string) {
    const items = await this.controlPrisma.partnerWithdrawal.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        partner: { select: { id: true, partnerCode: true, fullName: true, phone: true, kycStatus: true } },
        payment: true,
      },
    });
    return items.map((w) => ({
      ...w,
      reviewedAt: w.reviewedAt?.toISOString() ?? null,
      paidAt: w.paidAt?.toISOString() ?? null,
      createdAt: w.createdAt.toISOString(),
      updatedAt: w.updatedAt.toISOString(),
    }));
  }

  async adminReviewWithdrawal(
    withdrawalId: string,
    input: { action: 'APPROVE' | 'MARK_PAID' | 'REJECT'; externalTxRef?: string; adminNote?: string },
    actor: AuthenticatedUser,
    meta: PartnerRequestMeta,
  ) {
    const w = await this.controlPrisma.partnerWithdrawal.findUnique({
      where: { id: withdrawalId },
      include: { partner: true, payment: true },
    });
    if (!w) throw new NotFoundException('Demande de retrait introuvable.');
    if (w.status === 'PAID' || w.status === 'REJECTED') {
      throw new ConflictException('Cette demande de retrait est déjà clôturée.');
    }

    if (input.action === 'REJECT' && (!input.adminNote || input.adminNote.trim().length < 4)) {
      throw new BadRequestException('Une justification est requise pour refuser le retrait.');
    }

    const now = new Date();
    const res = await this.controlPrisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "partners" WHERE id = ${w.partnerId}::uuid FOR UPDATE`;

      if (input.action === 'APPROVE') {
        const updated = await tx.partnerWithdrawal.update({
          where: { id: withdrawalId },
          data: {
            status: 'APPROVED',
            reviewedByUserId: actor.userId,
            reviewedAt: now,
            adminNote: input.adminNote?.trim() || null,
          },
        });
        await this.logPartnerAudit(tx, {
          partnerId: w.partnerId,
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'WITHDRAWAL_APPROVED',
          entityType: 'PartnerWithdrawal',
          entityId: withdrawalId,
          reason: input.adminNote ?? null,
          ipAddress: meta.ipAddress ?? null,
        });
        return updated;
      }

      if (input.action === 'MARK_PAID') {
        if (w.payment) {
          throw new ConflictException('Ce retrait a déjà donné lieu à un paiement enregistré.');
        }
        const updated = await tx.partnerWithdrawal.update({
          where: { id: withdrawalId },
          data: {
            status: 'PAID',
            reviewedByUserId: actor.userId,
            reviewedAt: w.reviewedAt ?? now,
            paidAt: now,
            adminNote: input.adminNote?.trim() || w.adminNote,
          },
        });
        const payment = await tx.partnerPayment.create({
          data: {
            reference: generateReference('PAY-PRT'),
            partnerId: w.partnerId,
            withdrawalId: w.id,
            amountXof: w.amountXof,
            paymentMethodCode: w.paymentMethodCode,
            externalTxRef: input.externalTxRef?.trim() || null,
            proofNote: input.adminNote?.trim() || null,
            paidByUserId: actor.userId,
            paidAt: now,
          },
        });
        await this.recomputeWalletTx(tx, w.partnerId);
        await this.logPartnerAudit(tx, {
          partnerId: w.partnerId,
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PARTNER_WITHDRAWAL_PAID',
          entityType: 'PartnerPayment',
          entityId: payment.id,
          afterData: { withdrawalRef: w.reference, paymentRef: payment.reference, amountXof: w.amountXof, externalTxRef: payment.externalTxRef },
          ipAddress: meta.ipAddress ?? null,
        });
        return updated;
      }

      // REJECT -> libère les fonds vers disponible
      const rejected = await tx.partnerWithdrawal.update({
        where: { id: withdrawalId },
        data: {
          status: 'REJECTED',
          reviewedByUserId: actor.userId,
          reviewedAt: now,
          adminNote: input.adminNote?.trim() || null,
        },
      });
      await this.recomputeWalletTx(tx, w.partnerId);
      await this.logPartnerAudit(tx, {
        partnerId: w.partnerId,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'WITHDRAWAL_REJECTED',
        entityType: 'PartnerWithdrawal',
        entityId: withdrawalId,
        reason: input.adminNote ?? null,
        ipAddress: meta.ipAddress ?? null,
      });
      return rejected;
    });

    await this.notificationsService.create({
      recipientUserId: w.partner.userId,
      type: 'CASH_FINANCE',
      priority: input.action === 'REJECT' ? 'WARNING' : 'INFO',
      title:
        input.action === 'MARK_PAID'
          ? `Retrait payé : ${w.amountXof.toLocaleString('fr-FR')} FCFA ✅`
          : input.action === 'APPROVE'
            ? 'Demande de retrait validée'
            : 'Demande de retrait refusée',
      message:
        input.action === 'MARK_PAID'
          ? `Votre paiement (${w.reference}) de ${w.amountXof.toLocaleString('fr-FR')} FCFA a été effectué${input.externalTxRef ? ` · Réf: ${input.externalTxRef}` : ''}.`
          : input.action === 'APPROVE'
            ? `Votre retrait (${w.reference}) est approuvé et en cours de versement.`
            : `Votre retrait (${w.reference}) a été refusé : ${input.adminNote}. Le solde a été recrédité.`,
      targetPath: '/partner/withdrawals',
    });

    return { ok: true, status: res.status };
  }

  async adminListDisputes() {
    const items = await this.controlPrisma.partnerDispute.findMany({
      orderBy: { createdAt: 'desc' },
      take: 150,
      include: {
        partner: { select: { id: true, partnerCode: true, fullName: true, phone: true } },
        merchant: { select: { id: true, name: true, phone: true } },
      },
    });
    return items.map((d) => ({
      ...d,
      resolvedAt: d.resolvedAt?.toISOString() ?? null,
      createdAt: d.createdAt.toISOString(),
    }));
  }

  async adminResolveDispute(
    disputeId: string,
    input: { status: string; reassignPartnerCode?: string; resolutionNote: string },
    actor: AuthenticatedUser,
    meta: PartnerRequestMeta,
  ) {
    const dispute = await this.controlPrisma.partnerDispute.findUnique({
      where: { id: disputeId },
      include: { partner: true },
    });
    if (!dispute) throw new NotFoundException('Litige introuvable.');

    if (input.status === 'RESOLVED_REASSIGN' && dispute.merchantId && input.reassignPartnerCode) {
      await this.adminManualAttribution(
        {
          merchantId: dispute.merchantId,
          partnerCode: input.reassignPartnerCode,
          reason: `Résolution litige : ${input.resolutionNote}`,
        },
        actor,
        meta,
      );
    }

    const updated = await this.controlPrisma.partnerDispute.update({
      where: { id: disputeId },
      data: {
        status: input.status,
        adminResolutionNote: input.resolutionNote,
        resolvedByUserId: actor.userId,
        resolvedAt: new Date(),
      },
    });

    await this.notificationsService.create({
      recipientUserId: dispute.partner.userId,
      type: 'PLATFORM',
      priority: 'INFO',
      title: `Décision sur votre réclamation`,
      message: `${input.resolutionNote}`,
      targetPath: '/partner/shops',
    });

    return updated;
  }

  async getReferralQr(userId: string, origin?: string) {
    const partner = await this.getPartnerByUserId(userId);
    const defaultOrigin = process.env.APP_URL || getEnv().CORS_ORIGINS.split(',')[0]?.trim() || '';
    const baseOrigin = (origin || defaultOrigin).replace(/\/+$/, '');
    const referralUrl = `${baseOrigin}/register?ref=${encodeURIComponent(partner.partnerCode)}`;
    const pngDataUrl = await QRCode.toDataURL(referralUrl, {
      margin: 2,
      width: 320,
      color: { dark: '#0B2B26', light: '#FFFFFF' },
    });
    return {
      partnerCode: partner.partnerCode,
      referralUrl,
      pngDataUrl,
    };
  }

  async adminUpdateProgramSettings(input: any, actor: AuthenticatedUser, meta: PartnerRequestMeta) {
    const current = await this.getOrInitProgramSettings();
    const updated = await this.controlPrisma.partnerProgramSettings.update({
      where: { id: 'DEFAULT' },
      data: {
        commissionRateBps: input.commissionRateBps,
        minWithdrawalXof: input.minWithdrawalXof,
        commissionHoldDays: input.commissionHoldDays,
        processingDelayLabel: input.processingDelayLabel.trim(),
        isRegistrationOpen: Boolean(input.isRegistrationOpen),
      },
    });

    await this.logPartnerAudit(this.controlPrisma, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PARTNER_PROGRAM_SETTINGS_UPDATED',
      entityType: 'PartnerProgramSettings',
      entityId: 'DEFAULT',
      beforeData: current,
      afterData: updated,
      ipAddress: meta.ipAddress ?? null,
    });

    return updated;
  }
}

@ApiTags('Programme Partenaires')
@ApiBearerAuth()
@Controller()
export class PartnersController {
  constructor(private readonly partnersService: PartnersService) {}

  private extractMeta(req: RequestWithAuth): PartnerRequestMeta {
    return {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    };
  }

  // --- Endpoints publics ---

  @Public()
  @Get('public/partners/resolve/:code')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Vérifier un code/lien partenaire pour l’attribution commerçant' })
  resolveReferral(@Param('code') code: string) {
    return this.partnersService.resolvePublicReferralCode(code);
  }

  // --- Espace personnel Partenaire ---

  @Get('partner/dashboard')
  @Roles('PARTNER')
  getDashboard(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.getPartnerDashboard(user.userId);
  }

  @Get('partner/qr')
  @Roles('PARTNER')
  getReferralQr(@CurrentUser() user: AuthenticatedUser, @Query('origin') origin?: string) {
    return this.partnersService.getReferralQr(user.userId, origin);
  }

  @Get('partner/shops')
  @Roles('PARTNER')
  getShops(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.getPartnerShops(user.userId);
  }

  @Post('partner/shops/enroll')
  @Roles('PARTNER')
  @ApiOperation({ summary: 'Inscrire une boutique prospect (code provisoire 0–9, paiement requis côté commerçant)' })
  enrollMerchant(
    @Body(new ZodValidationPipe(partnerEnrollMerchantSchema)) body: PartnerEnrollMerchantInput,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.partnersService.enrollMerchantByPartner(user, body, this.extractMeta(req));
  }

  @Get('partner/commissions')
  @Roles('PARTNER')
  getCommissions(@CurrentUser() user: AuthenticatedUser, @Query('status') status?: string) {
    return this.partnersService.getPartnerCommissions(user.userId, status);
  }

  @Post('partner/kyc')
  @Roles('PARTNER')
  submitKyc(
    @Body(new ZodValidationPipe(submitPartnerKycSchema)) body: SubmitPartnerKycInput,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.partnersService.submitKyc(user, body, this.extractMeta(req));
  }

  @Get('partner/withdrawals')
  @Roles('PARTNER')
  getWithdrawals(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.getPartnerWithdrawalsOverview(user.userId);
  }

  @Post('partner/withdrawals')
  @Roles('PARTNER')
  requestWithdrawal(
    @Body(new ZodValidationPipe(requestPartnerWithdrawalSchema)) body: RequestPartnerWithdrawalInput,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.partnersService.requestWithdrawal(user, body, this.extractMeta(req));
  }

  @Post('partner/disputes')
  @Roles('PARTNER')
  createDispute(
    @Body(new ZodValidationPipe(createPartnerDisputeSchema)) body: CreatePartnerDisputeInput,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.partnersService.createDispute(user, body, this.extractMeta(req));
  }

  // --- Espace Super Admin (Gestion des partenaires) ---

  @Get('admin/partners/overview')
  @Roles('SUPER_ADMIN')
  adminOverview() {
    return this.partnersService.adminGetOverview();
  }

  @Get('admin/partners')
  @Roles('SUPER_ADMIN')
  adminListPartners(
    @Query('status') status?: string,
    @Query('kycStatus') kycStatus?: string,
    @Query('search') search?: string,
  ) {
    return this.partnersService.adminListPartners({ status, kycStatus, search });
  }

  @Get('admin/partners/referrals/all')
  @Roles('SUPER_ADMIN')
  adminListReferrals() {
    return this.partnersService.adminListReferrals();
  }

  @Post('admin/partners/referrals/manual')
  @Roles('SUPER_ADMIN')
  adminManualReferral(
    @Body(new ZodValidationPipe(adminManualReferralSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.partnersService.adminManualAttribution(body, user, this.extractMeta(req));
  }

  @Get('admin/partners/commissions/all')
  @Roles('SUPER_ADMIN')
  adminListCommissions(@Query('status') status?: string) {
    return this.partnersService.adminListCommissions(status);
  }

  @Post('admin/partners/commissions/:id/status')
  @Roles('SUPER_ADMIN')
  adminUpdateCommissionStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(adminUpdateCommissionSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.partnersService.adminUpdateCommissionStatus(id, body.status, body.reason, user, this.extractMeta(req));
  }

  @Get('admin/partners/withdrawals/all')
  @Roles('SUPER_ADMIN')
  adminListWithdrawals(@Query('status') status?: string) {
    return this.partnersService.adminListWithdrawals(status);
  }

  @Post('admin/partners/withdrawals/:id/review')
  @Roles('SUPER_ADMIN')
  adminReviewWithdrawal(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewPartnerWithdrawalSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.partnersService.adminReviewWithdrawal(id, body, user, this.extractMeta(req));
  }

  @Get('admin/partners/disputes/all')
  @Roles('SUPER_ADMIN')
  adminListDisputes() {
    return this.partnersService.adminListDisputes();
  }

  @Post('admin/partners/disputes/:id/resolve')
  @Roles('SUPER_ADMIN')
  adminResolveDispute(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(resolvePartnerDisputeSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.partnersService.adminResolveDispute(id, body, user, this.extractMeta(req));
  }

  @Get('admin/partners/program-settings')
  @Roles('SUPER_ADMIN')
  adminGetSettings() {
    return this.partnersService.getOrInitProgramSettings();
  }

  @Post('admin/partners/program-settings')
  @Roles('SUPER_ADMIN')
  adminUpdateSettings(
    @Body(new ZodValidationPipe(updatePartnerProgramSettingsSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.partnersService.adminUpdateProgramSettings(body, user, this.extractMeta(req));
  }

  @Post('admin/partners/payments/:paymentId/cancel')
  @Roles('SUPER_ADMIN')
  adminCancelPaymentCommission(
    @Param('paymentId') paymentId: string,
    @Body() body: { reason?: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.partnersService.cancelCommissionForPayment(
      paymentId,
      body?.reason?.trim() || 'Paiement annulé / remboursé par l’administration',
      user,
    );
  }

  @Get('admin/partners/:id')
  @Roles('SUPER_ADMIN')
  adminGetPartnerDetail(@Param('id') id: string) {
    return this.partnersService.adminGetPartnerDetail(id);
  }

  @Post('admin/partners/:id/status')
  @Roles('SUPER_ADMIN')
  adminUpdatePartnerStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePartnerStatusSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.partnersService.adminUpdatePartnerStatus(id, body.status, body.reason, user, this.extractMeta(req));
  }

  @Post('admin/partners/:id/kyc/review')
  @Roles('SUPER_ADMIN')
  adminReviewKyc(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewPartnerKycSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.partnersService.adminReviewKyc(id, body.decision, body.reason, user, this.extractMeta(req));
  }
}

@Module({
  imports: [ShopsModule],
  controllers: [PartnersController],
  providers: [PartnersService],
  exports: [PartnersService],
})
export class PartnersModule {}
