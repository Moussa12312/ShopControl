import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  cancelSubscriptionSchema,
  checkOrangeMoneyRecentness,
  confirmSubscriptionRefundSchema,
  createAnnouncementSchema,
  createPlatformExpenseSchema,
  createSupportTicketSchema,
  extractAmountXofFromSms,
  flagFraudRenewalSchema,
  parseOrangeMoneyReference,
  PLATFORM_MODULES,
  recordPlatformPaymentSchema,
  replySupportTicketSchema,
  requestSubscriptionRenewalSchema,
  resolveSubscriptionPaymentInput,
  reviewSubscriptionRenewalSchema,
  SubscriptionBillingCycle,
  updatePlatformPlanConfigSchema,
  updateSupportTicketStatusSchema,
  upsertSubscriptionSchema,
} from '@shopcontrol/shared';
import { AllowSuspendedWrite, CurrentUser, Public, Roles } from '../../common/auth/auth.decorators';
import { AuthenticatedUser, RequestWithAuth } from '../../common/auth/request-context.types';
import { ControlPrismaService } from '../../common/database/control-prisma.service';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.module';
import { PartnersModule, PartnersService } from '../partners/partners.module';
import { RequestMeta } from '../auth/auth.service';

const DEFAULT_PLATFORM_PLANS: Array<{
  code: string;
  name: string;
  tagline: string;
  badge: string | null;
  monthlyPriceXof: number;
  yearlyPriceXof: number;
  directSalePriceXof: number;
  allowMonthly: boolean;
  allowYearly: boolean;
  allowDirectSale: boolean;
  trialDays: number;
  maxShops: number;
  maxAgentsPerShop: number;
  features: string[];
  isActive: boolean;
  sortOrder: number;
}> = [
  {
    code: 'STARTER',
    name: 'Starter',
    tagline: 'Idéal pour démarrer avec une boutique organisée.',
    badge: null,
    monthlyPriceXof: 15000,
    yearlyPriceXof: 150000,
    directSalePriceXof: 350000,
    allowMonthly: true,
    allowYearly: true,
    allowDirectSale: true,
    trialDays: 7,
    maxShops: 1,
    maxAgentsPerShop: 3,
    features: [
      '1 boutique avec base de données dédiée',
      'Jusqu’à 3 comptes agents',
      'Caisse POS rapide, Stocks & Dépenses',
      'Vitrine QR publique & suivi commandes',
    ],
    isActive: true,
    sortOrder: 0,
  },
  {
    code: 'PRO',
    name: 'Pro Multi-Boutiques',
    tagline: 'Le choix recommandé pour les commerçants en croissance.',
    badge: 'Recommandé',
    monthlyPriceXof: 25000,
    yearlyPriceXof: 250000,
    directSalePriceXof: 600000,
    allowMonthly: true,
    allowYearly: true,
    allowDirectSale: true,
    trialDays: 7,
    maxShops: 5,
    maxAgentsPerShop: 10,
    features: [
      'Jusqu’à 5 boutiques isolées',
      'Jusqu’à 10 agents / boutique',
      'Transferts inter-boutiques & Bilans consolidés',
      'Achats fournisseurs, créances clients & Messagerie',
    ],
    isActive: true,
    sortOrder: 1,
  },
  {
    code: 'ENTERPRISE',
    name: 'Entreprise',
    tagline: 'Puissance maximale pour réseaux de boutiques et grossistes.',
    badge: null,
    monthlyPriceXof: 50000,
    yearlyPriceXof: 500000,
    directSalePriceXof: 1200000,
    allowMonthly: true,
    allowYearly: true,
    allowDirectSale: true,
    trialDays: 7,
    maxShops: 20,
    maxAgentsPerShop: 50,
    features: [
      'Jusqu’à 20 boutiques',
      'Jusqu’à 50 agents / boutique',
      'Tous les modules inclus sans limite',
      'Support prioritaire & accompagnement dédié',
    ],
    isActive: true,
    sortOrder: 2,
  },
];

@Injectable()
export class PlatformService {
  constructor(
    private readonly controlPrisma: ControlPrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly partnersService: PartnersService,
  ) {}

  private formatPlan(p: any) {
    return {
      code: p.code,
      name: p.name,
      tagline: p.tagline,
      badge: p.badge ?? null,
      monthlyPriceXof: p.monthlyPriceXof,
      yearlyPriceXof: p.yearlyPriceXof,
      directSalePriceXof: p.directSalePriceXof,
      allowMonthly: Boolean(p.allowMonthly),
      allowYearly: Boolean(p.allowYearly),
      allowDirectSale: Boolean(p.allowDirectSale),
      trialDays: p.trialDays,
      maxShops: p.maxShops,
      maxAgentsPerShop: p.maxAgentsPerShop,
      features: Array.isArray(p.features) ? (p.features as string[]) : [],
      isActive: Boolean(p.isActive),
      sortOrder: p.sortOrder,
      updatedAt: p.updatedAt ? p.updatedAt.toISOString() : new Date().toISOString(),
    };
  }

  async ensureDefaultPlans(): Promise<void> {
    const count = await this.controlPrisma.platformPlanConfig.count();
    if (count > 0) return;
    for (const plan of DEFAULT_PLATFORM_PLANS) {
      await this.controlPrisma.platformPlanConfig.upsert({
        where: { code: plan.code },
        create: {
          code: plan.code,
          name: plan.name,
          tagline: plan.tagline,
          badge: plan.badge,
          monthlyPriceXof: plan.monthlyPriceXof,
          yearlyPriceXof: plan.yearlyPriceXof,
          directSalePriceXof: plan.directSalePriceXof,
          allowMonthly: plan.allowMonthly,
          allowYearly: plan.allowYearly,
          allowDirectSale: plan.allowDirectSale,
          trialDays: plan.trialDays,
          maxShops: plan.maxShops,
          maxAgentsPerShop: plan.maxAgentsPerShop,
          features: plan.features as object,
          isActive: plan.isActive,
          sortOrder: plan.sortOrder,
        },
        update: {},
      });
    }
  }

  async listPublicPlans() {
    await this.ensureDefaultPlans();
    const plans = await this.controlPrisma.platformPlanConfig.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    return plans.map((p) => this.formatPlan(p));
  }

  async listAdminPlans() {
    await this.ensureDefaultPlans();
    const plans = await this.controlPrisma.platformPlanConfig.findMany({
      orderBy: { sortOrder: 'asc' },
    });
    return plans.map((p) => this.formatPlan(p));
  }

  async updatePlanConfig(
    code: string,
    input: any,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    await this.ensureDefaultPlans();
    const existing = await this.controlPrisma.platformPlanConfig.findUnique({ where: { code } });
    if (!existing) {
      throw new NotFoundException(`Formule « ${code} » introuvable.`);
    }

    const updated = await this.controlPrisma.platformPlanConfig.update({
      where: { code },
      data: {
        name: input.name,
        tagline: input.tagline ?? '',
        badge: input.badge?.trim() || null,
        monthlyPriceXof: input.monthlyPriceXof,
        yearlyPriceXof: input.yearlyPriceXof,
        directSalePriceXof: input.directSalePriceXof,
        allowMonthly: Boolean(input.allowMonthly),
        allowYearly: Boolean(input.allowYearly),
        allowDirectSale: Boolean(input.allowDirectSale),
        trialDays: input.trialDays ?? 7,
        maxShops: input.maxShops,
        maxAgentsPerShop: input.maxAgentsPerShop,
        features: (input.features || []) as object,
        isActive: input.isActive !== undefined ? Boolean(input.isActive) : true,
      },
    });

    await this.auditService.recordControl({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PLATFORM_PLAN_UPDATED',
      entityType: 'PlatformPlanConfig',
      entityId: code,
      afterData: {
        monthlyPriceXof: updated.monthlyPriceXof,
        yearlyPriceXof: updated.yearlyPriceXof,
        directSalePriceXof: updated.directSalePriceXof,
        trialDays: updated.trialDays,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    return this.formatPlan(updated);
  }

  private formatSubscription(sub: any) {
    return {
      ...sub,
      currentPeriodStart: sub.currentPeriodStart.toISOString(),
      currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
      trialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
      guaranteeEndsAt: sub.guaranteeEndsAt?.toISOString() ?? null,
      cancelledAt: sub.cancelledAt?.toISOString() ?? null,
      refundedAt: sub.refundedAt?.toISOString() ?? null,
      updatedAt: sub.updatedAt.toISOString(),
    };
  }

  async getOrInitSubscription(merchantId: string) {
    let sub = await this.controlPrisma.merchantSubscription.findUnique({ where: { merchantId } });
    if (!sub) {
      const nextMonth = new Date(Date.now() + 30 * 86_400_000);
      sub = await this.controlPrisma.merchantSubscription.create({
        data: {
          merchantId,
          planCode: 'PRO',
          billingCycle: 'MONTHLY',
          priceXof: 25000,
          monthlyPriceXof: 25000,
          maxShops: 5,
          maxAgentsPerShop: 10,
          enabledModules: [...PLATFORM_MODULES] as object,
          currentPeriodEnd: nextMonth,
          autoSuspendGraceDays: 4,
        },
      });
    }
    return this.formatSubscription(sub);
  }

  async listSubscriptions() {
    const merchants = await this.controlPrisma.merchant.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        subscription: true,
        _count: { select: { shops: true, platformPayments: true } },
      },
    });
    return Promise.all(
      merchants.map(async (m) => ({
        merchantId: m.id,
        merchantName: m.name,
        status: m.status,
        shopsCount: m._count.shops,
        paymentsCount: m._count.platformPayments,
        subscription: m.subscription
          ? this.formatSubscription(m.subscription)
          : await this.getOrInitSubscription(m.id),
      })),
    );
  }

  async upsertSubscription(merchantId: string, input: any, actor: AuthenticatedUser, meta: RequestMeta) {
    const billingCycle: SubscriptionBillingCycle = input.billingCycle || 'MONTHLY';
    const priceXof = input.priceXof ?? input.monthlyPriceXof;
    const periodEnd = input.currentPeriodEnd
      ? new Date(input.currentPeriodEnd)
      : billingCycle === 'DIRECT_SALE'
        ? new Date('2099-12-31T23:59:59.000Z')
        : billingCycle === 'YEARLY'
          ? new Date(Date.now() + 365 * 86_400_000)
          : new Date(Date.now() + 30 * 86_400_000);

    const sub = await this.controlPrisma.merchantSubscription.upsert({
      where: { merchantId },
      create: {
        merchantId,
        planCode: input.planCode,
        billingCycle,
        priceXof,
        monthlyPriceXof: input.monthlyPriceXof,
        maxShops: input.maxShops,
        maxAgentsPerShop: input.maxAgentsPerShop,
        enabledModules: input.enabledModules as object,
        currentPeriodEnd: periodEnd,
        autoSuspendGraceDays: input.autoSuspendGraceDays ?? 4,
      },
      update: {
        planCode: input.planCode,
        billingCycle,
        priceXof,
        monthlyPriceXof: input.monthlyPriceXof,
        maxShops: input.maxShops,
        maxAgentsPerShop: input.maxAgentsPerShop,
        enabledModules: input.enabledModules as object,
        currentPeriodEnd: periodEnd,
        autoSuspendGraceDays: input.autoSuspendGraceDays ?? 4,
      },
    });

    await this.auditService.recordControl({
      merchantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SUBSCRIPTION_UPDATED',
      entityType: 'MerchantSubscription',
      entityId: sub.id,
      afterData: {
        planCode: sub.planCode,
        billingCycle: sub.billingCycle,
        priceXof: sub.priceXof,
        monthlyPriceXof: sub.monthlyPriceXof,
        maxShops: sub.maxShops,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    return sub;
  }

  async listPlatformPayments(merchantId?: string) {
    const items = await this.controlPrisma.platformPayment.findMany({
      where: merchantId ? { merchantId } : undefined,
      orderBy: { paidAt: 'desc' },
      take: 100,
      include: { merchant: { select: { id: true, name: true } } },
    });
    return items.map((p) => ({
      ...p,
      paidAt: p.paidAt.toISOString(),
      createdAt: p.createdAt.toISOString(),
    }));
  }

  async recordPlatformPayment(input: any, actor: AuthenticatedUser, meta: RequestMeta) {
    const merchant = await this.controlPrisma.merchant.findUnique({ where: { id: input.merchantId } });
    if (!merchant) throw new NotFoundException('Marchand introuvable.');

    const payment = await this.controlPrisma.platformPayment.create({
      data: {
        merchantId: input.merchantId,
        amountXof: input.amountXof,
        paymentMethodCode: input.paymentMethodCode,
        reference: input.reference || null,
        periodLabel: input.periodLabel,
        notes: input.notes || null,
        recordedByUserId: actor.userId,
      },
    });

    if (input.reactivateIfPastDue && merchant.status === 'PAST_DUE') {
      await this.controlPrisma.merchant.update({
        where: { id: merchant.id },
        data: { status: 'ACTIVE', statusReason: 'Paiement d’abonnement enregistré', gracePeriodEndsAt: null },
      });
    }

    await this.auditService.recordControl({
      merchantId: merchant.id,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PLATFORM_PAYMENT_RECORDED',
      entityType: 'PlatformPayment',
      entityId: payment.id,
      afterData: { amountXof: payment.amountXof, periodLabel: payment.periodLabel },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    await this.notificationsService.notifyMerchantOwners(merchant.id, {
      type: 'PLATFORM',
      priority: 'INFO',
      title: 'Paiement d’abonnement confirmé',
      message: `Paiement de ${payment.amountXof} FCFA enregistré pour la période « ${payment.periodLabel} ».`,
      targetPath: '/owner/settings',
    });

    await this.partnersService.creditCommissionForPayment(payment.id, undefined, meta);

    return payment;
  }

  // --- Renouvellement / activation d'abonnement (essai terminé, impayé, suspendu) ---

  private cyclePrice(plan: { monthlyPriceXof: number; yearlyPriceXof: number; directSalePriceXof: number }, cycle: string) {
    return cycle === 'YEARLY'
      ? plan.yearlyPriceXof
      : cycle === 'DIRECT_SALE'
        ? plan.directSalePriceXof
        : plan.monthlyPriceXof;
  }

  async getRenewalOverview(merchantId: string) {
    const [merchant, requests, latestPaid] = await Promise.all([
      this.controlPrisma.merchant.findUnique({
        where: { id: merchantId },
        select: { status: true, statusReason: true, gracePeriodEndsAt: true },
      }),
      this.controlPrisma.subscriptionRenewalRequest.findMany({
        where: { merchantId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.controlPrisma.platformPayment.findFirst({
        where: { merchantId, isRefundedOrCancelled: false },
        orderBy: { paidAt: 'desc' },
        select: { amountXof: true, paidAt: true, paymentMethodCode: true, reference: true },
      }),
    ]);
    return {
      merchantStatus: merchant?.status ?? 'ACTIVE',
      statusReason: merchant?.statusReason ?? null,
      gracePeriodEndsAt: merchant?.gracePeriodEndsAt?.toISOString() ?? null,
      latestPaidPayment: latestPaid
        ? { ...latestPaid, paidAt: latestPaid.paidAt.toISOString() }
        : null,
      renewalRequests: requests.map((r) => ({
        ...r,
        reviewedAt: r.reviewedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async requestRenewal(input: any, actor: AuthenticatedUser, meta: RequestMeta) {
    if (!actor.merchantId) throw new ForbiddenException('Marchand manquant.');
    const sub = await this.getOrInitSubscription(actor.merchantId);
    await this.ensureDefaultPlans();

    const planCode: string = input.planCode || sub.planCode;
    const plan = await this.controlPrisma.platformPlanConfig.findUnique({ where: { code: planCode } });
    if (!plan || !plan.isActive) throw new BadRequestException('Formule indisponible.');

    const cycle: string = input.billingCycle;
    const allowed =
      cycle === 'YEARLY' ? plan.allowYearly : cycle === 'DIRECT_SALE' ? plan.allowDirectSale : plan.allowMonthly;
    if (!allowed) throw new BadRequestException('Ce mode de facturation n’est pas proposé pour cette formule.');

    const pending = await this.controlPrisma.subscriptionRenewalRequest.findFirst({
      where: { merchantId: actor.merchantId, status: 'PENDING' },
    });
    if (pending) {
      throw new ConflictException({
        code: 'RENEWAL_ALREADY_PENDING',
        message: 'Une demande est déjà en cours de vérification par l’équipe ShopControl.',
      });
    }

    const methodCode = (input.paymentMethodCode || '').trim().toUpperCase();
    const resolvedPayment = resolveSubscriptionPaymentInput({
      methodCode,
      reference: input.reference,
      rawSms: input.paymentProofText,
      isExternalPayment: input.isExternalPayment,
    });
    if (!resolvedPayment.valid) {
      throw new BadRequestException({
        code:
          methodCode === 'ORANGE_MONEY'
            ? 'INVALID_ORANGE_MONEY_REFERENCE'
            : 'INVALID_PAYMENT_REFERENCE',
        message: resolvedPayment.error,
      });
    }
    const normalizedRef = resolvedPayment.normalizedReference;
    const omCheck = resolvedPayment.orangeMoney;

    const [dupReq, dupPaid] = await Promise.all([
      this.controlPrisma.subscriptionRenewalRequest.findFirst({
        where: { reference: { equals: normalizedRef, mode: 'insensitive' } },
        select: { id: true },
      }),
      this.controlPrisma.platformPayment.findFirst({
        where: { reference: { equals: normalizedRef, mode: 'insensitive' } },
        select: { id: true },
      }),
    ]);
    if (dupReq || dupPaid) {
      throw new ConflictException({
        code: 'DUPLICATE_PAYMENT_REFERENCE',
        message: 'Cette référence de transfert a déjà été utilisée.',
      });
    }

    // Le montant est TOUJOURS recalculé côté serveur à partir de la grille tarifaire.
    const amountXof = this.cyclePrice(plan, cycle);
    const amountMismatch = Boolean(
      resolvedPayment.smsAmountXof && resolvedPayment.smsAmountXof !== amountXof,
    );
    const merchantInfo = await this.controlPrisma.merchant.findUnique({
      where: { id: actor.merchantId },
      select: { defaultTimezone: true },
    });
    const now = new Date();
    const omRecent =
      !resolvedPayment.isExternalPayment && !amountMismatch && omCheck
        ? checkOrangeMoneyRecentness(omCheck, {
            now,
            timeZone: merchantInfo?.defaultTimezone || 'Africa/Bamako',
          })
        : null;
    const autoActivate = Boolean(omRecent?.isRecent);

    if (autoActivate) {
      let autoResult: { created: any; createdPayment: any; newEnd: Date };
      try {
        autoResult = await this.controlPrisma.$transaction(async (tx) => {
          const created = await tx.subscriptionRenewalRequest.create({
            data: {
              merchantId: actor.merchantId!,
              planCode,
              billingCycle: cycle,
              amountXof,
              paymentMethodCode: methodCode,
              reference: normalizedRef,
              paymentProofText: resolvedPayment.rawSmsText,
              isExternalPayment: false,
              status: 'AUTO_APPROVED',
              reviewedAt: now,
              reviewNote: 'Activation automatique (réf. Orange Money récente) — SMS à confirmer.',
              requestedByUserId: actor.userId,
            },
          });

          const { createdPayment, newEnd } = await this.applySubscriptionActivationTx(tx, {
            merchantId: actor.merchantId!,
            planCode,
            billingCycle: cycle,
            amountXof,
            paymentMethodCode: methodCode,
            reference: normalizedRef,
            actorUserId: actor.userId,
            autoLabel: 'Activation automatique Orange Money (SMS à confirmer)',
            now,
          });

          return { created, createdPayment, newEnd };
        });
      } catch (e: any) {
        if (e?.code === 'P2002') {
          throw new ConflictException({
            code: 'DUPLICATE_PAYMENT_REFERENCE',
            message: 'Cette référence de transfert a déjà été utilisée.',
          });
        }
        throw e;
      }

      await this.partnersService.creditCommissionForPayment(
        autoResult.createdPayment.id,
        { planCode, billingCycle: cycle },
        meta,
      );

      await this.auditService.recordControl({
        merchantId: actor.merchantId,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'SUBSCRIPTION_RENEWAL_AUTO_ACTIVATED',
        entityType: 'SubscriptionRenewalRequest',
        entityId: autoResult.created.id,
        afterData: {
          planCode,
          billingCycle: cycle,
          amountXof,
          paymentMethodCode: methodCode,
          reference: normalizedRef,
          newPeriodEnd: autoResult.newEnd.toISOString(),
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
      });

      const admins = await this.controlPrisma.user.findMany({
        where: { role: 'SUPER_ADMIN', isActive: true },
        select: { id: true },
      });
      for (const a of admins) {
        await this.notificationsService.create({
          merchantId: actor.merchantId,
          recipientUserId: a.id,
          type: 'PLATFORM',
          priority: 'WARNING',
          title: '⚡ Paiement auto activé (à vérifier)',
          message: `${actor.fullName} — ${amountXof} FCFA (Orange Money), réf. ${normalizedRef} · Datée du ${omCheck ? `${omCheck.formattedDateFr} à ${omCheck.timeStr}` : ''} (écart ${Math.max(0, omRecent?.diffMinutes ?? 0)} min). Vérifiez votre SMS et confirmez ou suspendez si faux.`,
          targetPath: '/admin/platform',
        });
      }

      await this.notificationsService.notifyMerchantOwners(actor.merchantId, {
        type: 'PLATFORM',
        priority: 'INFO',
        title: 'Abonnement activé',
        message: `Paiement reconnu (${normalizedRef}). Votre abonnement est actif jusqu’au ${autoResult.newEnd.toLocaleDateString('fr-FR')}.`,
        targetPath: '/owner/subscription',
      });

      return {
        ...autoResult.created,
        autoActivated: true,
        currentPeriodEnd: autoResult.newEnd.toISOString(),
        createdAt: autoResult.created.createdAt.toISOString(),
      };
    }

    let created;
    try {
      created = await this.controlPrisma.subscriptionRenewalRequest.create({
        data: {
          merchantId: actor.merchantId,
          planCode,
          billingCycle: cycle,
          amountXof,
          paymentMethodCode: methodCode,
          reference: normalizedRef,
          paymentProofText: resolvedPayment.rawSmsText,
          isExternalPayment: resolvedPayment.isExternalPayment,
          reviewNote: resolvedPayment.isExternalPayment
            ? 'Dépôt kiosque / opérateur externe — validation manuelle requise.'
            : null,
          requestedByUserId: actor.userId,
        },
      });
    } catch (e: any) {
      if (e?.code === 'P2002') {
        throw new ConflictException({
          code: 'DUPLICATE_PAYMENT_REFERENCE',
          message: 'Cette référence de transfert a déjà été utilisée.',
        });
      }
      throw e;
    }

    await this.auditService.recordControl({
      merchantId: actor.merchantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SUBSCRIPTION_RENEWAL_REQUESTED',
      entityType: 'SubscriptionRenewalRequest',
      entityId: created.id,
      afterData: {
        planCode,
        billingCycle: cycle,
        amountXof,
        paymentMethodCode: methodCode,
        reference: normalizedRef,
        isExternalPayment: resolvedPayment.isExternalPayment,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    const admins = await this.controlPrisma.user.findMany({
      where: { role: 'SUPER_ADMIN', isActive: true },
      select: { id: true },
    });
    const omDateNotice = omCheck
      ? ` · Paiement daté du ${omCheck.formattedDateFr} à ${omCheck.timeStr}${omCheck.ageDays > 0 ? ` (il y a ${omCheck.ageDays} j)` : ''} — à vérifier avant validation`
      : resolvedPayment.isExternalPayment
        ? ' · Dépôt kiosque / opérateur externe — vérification manuelle requise'
        : '';
    const mismatchNotice = amountMismatch
      ? ` · ⚠️ Montant lu dans le SMS (${resolvedPayment.smsAmountXof?.toLocaleString('fr-FR')} F) ≠ offre`
      : '';
    for (const a of admins) {
      await this.notificationsService.create({
        merchantId: actor.merchantId,
        recipientUserId: a.id,
        type: 'PLATFORM',
        priority: amountMismatch || (omCheck && omCheck.ageDays >= 3) ? 'URGENT' : 'WARNING',
        title: 'Demande d’activation d’abonnement',
        message: `${actor.fullName} — ${amountXof} FCFA (${methodCode}), réf. ${normalizedRef}${omDateNotice}${mismatchNotice}.`,
        targetPath: '/admin/platform',
      });
    }
    return { ...created, autoActivated: false, createdAt: created.createdAt.toISOString() };
  }

  /**
   * Prolonge l'abonnement, crée le PlatformPayment et réactive marchand + boutiques au sein d'une transaction.
   */
  private async applySubscriptionActivationTx(
    tx: any,
    params: {
      merchantId: string;
      planCode: string;
      billingCycle: string;
      amountXof: number;
      paymentMethodCode: string;
      reference: string;
      actorUserId: string;
      autoLabel?: string;
      now: Date;
    },
  ) {
    const { merchantId, planCode, billingCycle, amountXof, paymentMethodCode, reference, actorUserId, autoLabel, now } =
      params;

    const [existingSub, plan, priorPaymentsCount] = await Promise.all([
      tx.merchantSubscription.findUnique({ where: { merchantId } }),
      tx.platformPlanConfig.findUnique({ where: { code: planCode } }),
      tx.platformPayment.count({
        where: { merchantId, isRefundedOrCancelled: false },
      }),
    ]);

    const currentEnd = existingSub ? new Date(existingSub.currentPeriodEnd) : new Date(now.getTime());
    const base = currentEnd > now ? currentEnd : now;
    const newEnd =
      billingCycle === 'DIRECT_SALE'
        ? new Date('2099-12-31T23:59:59.000Z')
        : new Date(base.getTime() + (billingCycle === 'YEARLY' ? 365 : 30) * 86_400_000);

    // La semaine d'essai remboursable (7 jours) s'applique UNIQUEMENT au 1er paiement (jamais aux renouvellements).
    const guaranteeDays = Math.max(0, plan?.trialDays ?? 7);
    const isInitialPayment = priorPaymentsCount === 0;
    const guaranteeEndsAt =
      isInitialPayment && guaranteeDays > 0
        ? new Date(now.getTime() + guaranteeDays * 86_400_000)
        : null;
    const trialEndsAt = isInitialPayment ? guaranteeEndsAt : null;

    const createdPayment = await tx.platformPayment.create({
      data: {
        merchantId,
        amountXof,
        paymentMethodCode,
        reference,
        periodLabel: `Abonnement ${planCode} (${billingCycle}) jusqu’au ${newEnd.toLocaleDateString('fr-FR')}`,
        notes:
          autoLabel ||
          (isInitialPayment
            ? `Activation initiale validée (semaine d’essai ${guaranteeDays}j incluse)`
            : 'Demande de renouvellement approuvée'),
        recordedByUserId: actorUserId,
      },
    });

    if (existingSub) {
      await tx.merchantSubscription.update({
        where: { merchantId },
        data: {
          planCode,
          billingCycle,
          priceXof: amountXof,
          ...(plan
            ? {
                monthlyPriceXof: plan.monthlyPriceXof,
                maxShops: plan.maxShops,
                maxAgentsPerShop: plan.maxAgentsPerShop,
              }
            : {}),
          currentPeriodStart: now,
          currentPeriodEnd: newEnd,
          trialEndsAt,
          guaranteeEndsAt,
          cancelledAt: null,
          cancellationReason: null,
          refundStatus: 'NONE',
        },
      });
    } else {
      await tx.merchantSubscription.create({
        data: {
          merchantId,
          planCode,
          billingCycle,
          priceXof: amountXof,
          monthlyPriceXof: plan?.monthlyPriceXof ?? amountXof,
          maxShops: plan?.maxShops ?? 5,
          maxAgentsPerShop: plan?.maxAgentsPerShop ?? 10,
          enabledModules: [...PLATFORM_MODULES] as object,
          currentPeriodStart: now,
          currentPeriodEnd: newEnd,
          trialEndsAt,
          guaranteeEndsAt,
          autoSuspendGraceDays: 4,
        },
      });
    }

    await tx.merchant.update({
      where: { id: merchantId },
      data: { status: 'ACTIVE', statusReason: null, gracePeriodEndsAt: null },
    });

    await tx.shop.updateMany({
      where: { merchantId, status: 'SUSPENDED' },
      data: { status: 'ACTIVE', statusReason: null },
    });

    return { createdPayment, newEnd };
  }

  async listRenewalRequests(status?: string) {
    const items = await this.controlPrisma.subscriptionRenewalRequest.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { merchant: { select: { id: true, name: true, email: true, phone: true } } },
    });
    return items.map((r) => ({
      ...r,
      orangeMoneyInfo:
        !r.isExternalPayment && r.paymentMethodCode?.toUpperCase() === 'ORANGE_MONEY'
          ? parseOrangeMoneyReference(r.reference)
          : null,
      smsAmountXof: r.paymentProofText ? extractAmountXofFromSms(r.paymentProofText) : null,
      reviewedAt: r.reviewedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async approveRenewal(id: string, note: string | undefined, actor: AuthenticatedUser, meta: RequestMeta) {
    const now = new Date();
    const result = await this.controlPrisma.$transaction(async (tx) => {
      const req = await tx.subscriptionRenewalRequest.findUnique({ where: { id } });
      if (!req) throw new NotFoundException('Demande introuvable.');

      // Mise à jour atomique conditionnelle pour éliminer toute race condition concurrente
      const claim = await tx.subscriptionRenewalRequest.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: 'APPROVED', reviewedByUserId: actor.userId, reviewedAt: now, reviewNote: note ?? null },
      });
      if (claim.count !== 1) {
        throw new ConflictException('Cette demande a déjà été traitée.');
      }

      const { createdPayment, newEnd } = await this.applySubscriptionActivationTx(tx, {
        merchantId: req.merchantId,
        planCode: req.planCode,
        billingCycle: req.billingCycle,
        amountXof: req.amountXof,
        paymentMethodCode: req.paymentMethodCode,
        reference: req.reference,
        actorUserId: actor.userId,
        now,
      });

      return { req, createdPayment, newEnd };
    });

    const { req, createdPayment, newEnd } = result;

    await this.partnersService.creditCommissionForPayment(
      createdPayment.id,
      { planCode: req.planCode, billingCycle: req.billingCycle },
      meta,
    );

    await this.auditService.recordControl({
      merchantId: req.merchantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SUBSCRIPTION_RENEWAL_APPROVED',
      entityType: 'SubscriptionRenewalRequest',
      entityId: id,
      afterData: { amountXof: req.amountXof, newPeriodEnd: newEnd.toISOString() },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });
    await this.notificationsService.notifyMerchantOwners(req.merchantId, {
      type: 'PLATFORM',
      priority: 'INFO',
      title: 'Abonnement activé',
      message: `Votre paiement est confirmé. Abonnement actif jusqu’au ${newEnd.toLocaleDateString('fr-FR')}.`,
      targetPath: '/owner/subscription',
    });
    return { ok: true, currentPeriodEnd: newEnd.toISOString() };
  }

  /**
   * Confirme définitivement un paiement Orange Money qui avait été pré-activé automatiquement.
   */
  async confirmAutoRenewal(id: string, note: string | undefined, actor: AuthenticatedUser, meta: RequestMeta) {
    const req = await this.controlPrisma.subscriptionRenewalRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Demande introuvable.');

    const now = new Date();
    const claim = await this.controlPrisma.subscriptionRenewalRequest.updateMany({
      where: { id, status: 'AUTO_APPROVED' },
      data: {
        status: 'APPROVED',
        reviewedByUserId: actor.userId,
        reviewedAt: now,
        reviewNote: note?.trim() || 'SMS Orange Money vérifié et confirmé.',
      },
    });
    if (claim.count !== 1) {
      throw new ConflictException('Cette demande n’est plus en attente de confirmation.');
    }

    await this.auditService.recordControl({
      merchantId: req.merchantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SUBSCRIPTION_AUTO_PAYMENT_CONFIRMED',
      entityType: 'SubscriptionRenewalRequest',
      entityId: id,
      afterData: { reference: req.reference, amountXof: req.amountXof },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    return { ok: true };
  }

  /**
   * Déclare un paiement (activé automatiquement ou non) comme FAUX / non reçu,
   * annule le paiement et la commission partenaire, et suspend immédiatement le marchand avec motif clair.
   */
  async flagFraudRenewal(id: string, motif: string, actor: AuthenticatedUser, meta: RequestMeta) {
    const reason = motif.trim();
    const now = new Date();

    const outcome = await this.controlPrisma.$transaction(async (tx) => {
      const req = await tx.subscriptionRenewalRequest.findUnique({ where: { id } });
      if (!req) throw new NotFoundException('Demande introuvable.');

      const claim = await tx.subscriptionRenewalRequest.updateMany({
        where: { id, status: { in: ['AUTO_APPROVED', 'PENDING'] } },
        data: {
          status: 'REJECTED',
          reviewedByUserId: actor.userId,
          reviewedAt: now,
          reviewNote: reason,
        },
      });
      if (claim.count !== 1) {
        throw new ConflictException('Cette demande a déjà été traitée.');
      }

      const matchingPayment = await tx.platformPayment.findFirst({
        where: {
          merchantId: req.merchantId,
          reference: req.reference,
          isRefundedOrCancelled: false,
        },
      });
      if (matchingPayment) {
        await this.partnersService.cancelUnpaidCommissionForPaymentInTx(
          tx,
          matchingPayment.id,
          `Paiement refusé / non reçu : ${reason}`,
          { userId: actor.userId, role: actor.role },
        );
      }

      await tx.merchant.update({
        where: { id: req.merchantId },
        data: {
          status: 'SUSPENDED',
          statusReason: reason,
          gracePeriodEndsAt: null,
        },
      });

      await tx.shop.updateMany({
        where: { merchantId: req.merchantId, status: { not: 'TERMINATED' } },
        data: {
          status: 'SUSPENDED',
          statusReason: reason,
        },
      });

      await tx.merchantSubscription.updateMany({
        where: { merchantId: req.merchantId },
        data: {
          currentPeriodEnd: now,
          trialEndsAt: null,
          guaranteeEndsAt: null,
        },
      });

      return { req, cancelledPayment: Boolean(matchingPayment) };
    });

    await this.auditService.recordControl({
      merchantId: outcome.req.merchantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SUBSCRIPTION_FAKE_PAYMENT_SUSPENDED',
      entityType: 'SubscriptionRenewalRequest',
      entityId: id,
      reason,
      afterData: {
        reference: outcome.req.reference,
        amountXof: outcome.req.amountXof,
        cancelledPayment: outcome.cancelledPayment,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    await this.notificationsService.notifyMerchantOwners(outcome.req.merchantId, {
      type: 'PLATFORM',
      priority: 'URGENT',
      title: 'Compte suspendu — paiement non vérifié',
      message: `Votre compte a été suspendu (réf. ${outcome.req.reference}) : ${reason}. Soumettez une référence valide pour réactiver votre boutique.`,
      targetPath: '/owner/subscription',
    });

    return { ok: true };
  }

  async rejectRenewal(id: string, note: string | undefined, actor: AuthenticatedUser, meta: RequestMeta) {
    const req = await this.controlPrisma.subscriptionRenewalRequest.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Demande introuvable.');

    const claim = await this.controlPrisma.subscriptionRenewalRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'REJECTED', reviewedByUserId: actor.userId, reviewedAt: new Date(), reviewNote: note ?? null },
    });
    if (claim.count !== 1) throw new ConflictException('Cette demande a déjà été traitée.');
    await this.controlPrisma.merchant.updateMany({
      where: { id: req.merchantId, status: 'SUSPENDED' },
      data: {
        statusReason: note?.trim()
          ? `Paiement non validé : ${note.trim()}`
          : 'Paiement non validé — soumettez une nouvelle référence.',
      },
    });
    await this.auditService.recordControl({
      merchantId: req.merchantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SUBSCRIPTION_RENEWAL_REJECTED',
      entityType: 'SubscriptionRenewalRequest',
      entityId: id,
      afterData: { note: note ?? null },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });
    await this.notificationsService.notifyMerchantOwners(req.merchantId, {
      type: 'PLATFORM',
      priority: 'WARNING',
      title: 'Paiement d’abonnement non validé',
      message: `La référence ${req.reference} n’a pas pu être vérifiée${note ? ` : ${note}` : '.'} Soumettez une nouvelle demande.`,
      targetPath: '/owner/subscription',
    });
    return { ok: true };
  }

  /**
   * Résiliation par le propriétaire :
   * - Si effectuée dans la semaine d'essai (now <= guaranteeEndsAt) avec un paiement confirmé :
   *   ouvre un remboursement en attente (PENDING_REFUND), annule les commissions partenaires non payées et notifie le Super Admin.
   * - Après la semaine d'essai : résilie l'abonnement sans remboursement (NON_REFUNDABLE).
   */
  async cancelMySubscription(
    input: { reason?: string; refundPhone?: string },
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    if (!actor.merchantId) throw new ForbiddenException('Marchand manquant.');
    const merchantId = actor.merchantId;
    const now = new Date();

    const outcome = await this.controlPrisma.$transaction(async (tx) => {
      const [merchant, sub, latestPaid, confirmedPaymentsCount] = await Promise.all([
        tx.merchant.findUnique({ where: { id: merchantId }, select: { id: true, name: true, phone: true, status: true } }),
        tx.merchantSubscription.findUnique({ where: { merchantId } }),
        tx.platformPayment.findFirst({
          where: { merchantId, isRefundedOrCancelled: false },
          orderBy: { paidAt: 'desc' },
        }),
        tx.platformPayment.count({
          where: { merchantId, isRefundedOrCancelled: false },
        }),
      ]);
      if (!merchant || !sub) throw new NotFoundException('Abonnement introuvable.');
      if (merchant.status === 'TERMINATED' || sub.cancelledAt) {
        throw new ConflictException('Cet abonnement a déjà été résilié.');
      }

      const unconfirmedAuto =
        latestPaid?.reference
          ? await tx.subscriptionRenewalRequest.findFirst({
              where: {
                merchantId,
                reference: latestPaid.reference,
                status: 'AUTO_APPROVED',
              },
              select: { id: true },
            })
          : null;

      // Remboursable uniquement sur le tout premier paiement (1er mois) dans la semaine d'essai
      const withinGuarantee = Boolean(
        !unconfirmedAuto &&
          confirmedPaymentsCount === 1 &&
          sub.guaranteeEndsAt &&
          now.getTime() <= sub.guaranteeEndsAt.getTime() &&
          latestPaid &&
          !latestPaid.isRefundedOrCancelled,
      );

      if (unconfirmedAuto && latestPaid) {
        await tx.subscriptionRenewalRequest.update({
          where: { id: unconfirmedAuto.id },
          data: {
            status: 'REJECTED',
            reviewedAt: now,
            reviewNote: 'Résiliation avant confirmation SMS du paiement.',
          },
        });
        await this.partnersService.cancelUnpaidCommissionForPaymentInTx(
          tx,
          latestPaid.id,
          'Résiliation marchand avant confirmation SMS',
          { userId: actor.userId, role: actor.role },
        );
      }

      const refundStatus = withinGuarantee ? 'PENDING_REFUND' : 'NON_REFUNDABLE';
      const refundAmountXof = withinGuarantee && latestPaid ? latestPaid.amountXof : 0;
      const refundAccountPhone = withinGuarantee ? (input.refundPhone?.trim() || merchant.phone) : null;

      await tx.merchantSubscription.update({
        where: { merchantId },
        data: {
          cancelledAt: now,
          cancellationReason: input.reason?.trim() || null,
          refundStatus,
          refundAmountXof,
          refundAccountPhone,
          currentPeriodEnd: now,
        },
      });

      await tx.merchant.update({
        where: { id: merchantId },
        data: {
          status: 'TERMINATED',
          statusReason: withinGuarantee
            ? 'Abonnement résilié durant la semaine d’essai (remboursement en cours).'
            : 'Abonnement résilié par le propriétaire.',
        },
      });

      await tx.shop.updateMany({
        where: { merchantId, status: { not: 'TERMINATED' } },
        data: { status: 'TERMINATED', statusReason: 'Abonnement marchand résilié.' },
      });

      await tx.subscriptionRenewalRequest.updateMany({
        where: { merchantId, status: 'PENDING' },
        data: { status: 'REJECTED', reviewedAt: now, reviewNote: 'Abonnement résilié par le propriétaire.' },
      });

      if (withinGuarantee && latestPaid) {
        await this.partnersService.cancelUnpaidCommissionForPaymentInTx(
          tx,
          latestPaid.id,
          'Résiliation marchand durant la semaine d’essai (7 jours)',
          { userId: actor.userId, role: actor.role },
        );
      }

      return { merchantName: merchant.name, withinGuarantee, refundStatus, refundAmountXof, refundAccountPhone };
    });

    await this.auditService.recordControl({
      merchantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SUBSCRIPTION_CANCELLED_BY_OWNER',
      entityType: 'MerchantSubscription',
      entityId: merchantId,
      reason: input.reason?.trim() || null,
      afterData: {
        withinGuarantee: outcome.withinGuarantee,
        refundStatus: outcome.refundStatus,
        refundAmountXof: outcome.refundAmountXof,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    const admins = await this.controlPrisma.user.findMany({
      where: { role: 'SUPER_ADMIN', isActive: true },
      select: { id: true },
    });
    for (const a of admins) {
      await this.notificationsService.create({
        merchantId,
        recipientUserId: a.id,
        type: 'CASH_FINANCE',
        priority: outcome.withinGuarantee ? 'URGENT' : 'INFO',
        title: outcome.withinGuarantee
          ? `Remboursement 7j à effectuer : ${outcome.merchantName}`
          : `Abonnement résilié : ${outcome.merchantName}`,
        message: outcome.withinGuarantee
          ? `Résiliation durant la semaine d’essai — ${outcome.refundAmountXof.toLocaleString('fr-FR')} FCFA à retourner sur ${outcome.refundAccountPhone}.`
          : `Résiliation effectuée après la semaine d’essai (sans remboursement).`,
        targetPath: '/admin/finances',
      });
    }

    return {
      ok: true,
      refundEligible: outcome.withinGuarantee,
      refundStatus: outcome.refundStatus,
      refundAmountXof: outcome.refundAmountXof,
      refundAccountPhone: outcome.refundAccountPhone,
    };
  }

  async listRefundRequests() {
    const subs = await this.controlPrisma.merchantSubscription.findMany({
      where: { refundStatus: { in: ['PENDING_REFUND', 'REFUNDED'] } },
      orderBy: { cancelledAt: 'desc' },
      include: {
        merchant: { select: { id: true, name: true, email: true, phone: true } },
      },
    });
    return subs.map((s) => ({
      merchantId: s.merchantId,
      merchant: s.merchant,
      planCode: s.planCode,
      billingCycle: s.billingCycle,
      refundStatus: s.refundStatus,
      refundAmountXof: s.refundAmountXof,
      refundAccountPhone: s.refundAccountPhone,
      refundReference: s.refundReference,
      cancellationReason: s.cancellationReason,
      cancelledAt: s.cancelledAt?.toISOString() ?? null,
      refundedAt: s.refundedAt?.toISOString() ?? null,
    }));
  }

  async confirmSubscriptionRefund(
    merchantId: string,
    refundReference: string,
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const now = new Date();
    const res = await this.controlPrisma.$transaction(async (tx) => {
      const claim = await tx.merchantSubscription.updateMany({
        where: { merchantId, refundStatus: 'PENDING_REFUND' },
        data: {
          refundStatus: 'REFUNDED',
          refundReference: refundReference.trim(),
          refundedAt: now,
          refundedByUserId: actor.userId,
        },
      });
      if (claim.count !== 1) {
        throw new ConflictException('Aucun remboursement en attente pour ce marchand.');
      }

      const sub = await tx.merchantSubscription.findUnique({ where: { merchantId } });
      const latestPaid = await tx.platformPayment.findFirst({
        where: { merchantId, isRefundedOrCancelled: false },
        orderBy: { paidAt: 'desc' },
      });
      if (latestPaid) {
        await this.partnersService.cancelUnpaidCommissionForPaymentInTx(
          tx,
          latestPaid.id,
          `Remboursement confirmé (${refundReference.trim()})`,
          { userId: actor.userId, role: actor.role },
        );
      }

      return { amountXof: sub?.refundAmountXof ?? 0 };
    });

    await this.auditService.recordControl({
      merchantId,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SUBSCRIPTION_REFUND_CONFIRMED',
      entityType: 'MerchantSubscription',
      entityId: merchantId,
      afterData: { refundReference: refundReference.trim(), amountXof: res.amountXof },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    await this.notificationsService.notifyMerchantOwners(merchantId, {
      type: 'CASH_FINANCE',
      priority: 'INFO',
      title: 'Remboursement effectué',
      message: `Votre remboursement de ${res.amountXof.toLocaleString('fr-FR')} FCFA a été envoyé (réf. ${refundReference.trim()}).`,
      targetPath: '/owner/subscription',
    });

    return { ok: true };
  }

  async getPlatformFinances() {
    const [payments, commissions, expenses, refunds] = await Promise.all([
      this.controlPrisma.platformPayment.findMany({
        orderBy: { paidAt: 'desc' },
        take: 100,
        include: { merchant: { select: { id: true, name: true } } },
      }),
      this.controlPrisma.partnerCommission.findMany({
        where: { status: { not: 'CANCELLED' } },
        select: { commissionXof: true, status: true },
      }),
      this.controlPrisma.platformExpense.findMany({
        orderBy: { incurredAt: 'desc' },
        take: 200,
      }),
      this.listRefundRequests(),
    ]);

    const allPaymentsAgg = await this.controlPrisma.platformPayment.findMany({
      select: { amountXof: true, isRefundedOrCancelled: true },
    });

    const grossCollectedXof = allPaymentsAgg.reduce((sum, p) => sum + p.amountXof, 0);
    const refundsProcessedXof = allPaymentsAgg
      .filter((p) => p.isRefundedOrCancelled)
      .reduce((sum, p) => sum + p.amountXof, 0);
    const pendingRefundsXof = refunds
      .filter((r) => r.refundStatus === 'PENDING_REFUND')
      .reduce((sum, r) => sum + r.refundAmountXof, 0);

    const netCollectedXof = grossCollectedXof - refundsProcessedXof;
    const commissionsTotalXof = commissions.reduce((sum, c) => sum + c.commissionXof, 0);
    const commissionsPaidXof = commissions
      .filter((c) => c.status === 'PAID')
      .reduce((sum, c) => sum + c.commissionXof, 0);
    const commissionsDueXof = commissionsTotalXof - commissionsPaidXof;

    const domainExpenses = expenses.filter((e) => e.category === 'DOMAIN');
    const serverExpenses = expenses.filter((e) => e.category === 'SERVER');
    const domainExpensesXof = domainExpenses.reduce((sum, e) => sum + e.amountXof, 0);
    const serverExpensesXof = serverExpenses.reduce((sum, e) => sum + e.amountXof, 0);
    const totalExpensesXof = domainExpensesXof + serverExpensesXof;

    const netProfitXof = netCollectedXof - commissionsTotalXof - totalExpensesXof;
    const netProfitAfterPendingRefundsXof = netProfitXof - pendingRefundsXof;

    const serializeExpense = (e: any) => ({
      ...e,
      incurredAt: e.incurredAt.toISOString(),
      createdAt: e.createdAt.toISOString(),
    });

    return {
      summary: {
        grossCollectedXof,
        refundsProcessedXof,
        pendingRefundsXof,
        netCollectedXof,
        commissionsTotalXof,
        commissionsPaidXof,
        commissionsDueXof,
        domainExpensesXof,
        serverExpensesXof,
        totalExpensesXof,
        netProfitXof,
        netProfitAfterPendingRefundsXof,
      },
      domainExpenses: domainExpenses.map(serializeExpense),
      serverExpenses: serverExpenses.map(serializeExpense),
      refundRequests: refunds,
      recentPayments: payments.map((p) => ({
        id: p.id,
        merchantId: p.merchantId,
        merchantName: p.merchant.name,
        amountXof: p.amountXof,
        paymentMethodCode: p.paymentMethodCode,
        periodLabel: p.periodLabel,
        reference: p.reference,
        isRefundedOrCancelled: p.isRefundedOrCancelled,
        paidAt: p.paidAt.toISOString(),
      })),
    };
  }

  async createPlatformExpense(
    input: {
      category: 'DOMAIN' | 'SERVER';
      label: string;
      amountXof: number;
      billingPeriod?: string;
      notes?: string;
      incurredAt?: string;
    },
    actor: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const created = await this.controlPrisma.platformExpense.create({
      data: {
        category: input.category,
        label: input.label.trim(),
        amountXof: input.amountXof,
        billingPeriod: input.billingPeriod?.trim() || null,
        notes: input.notes?.trim() || null,
        incurredAt: input.incurredAt ? new Date(input.incurredAt) : new Date(),
        recordedByUserId: actor.userId,
      },
    });

    await this.auditService.recordControl({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PLATFORM_EXPENSE_CREATED',
      entityType: 'PlatformExpense',
      entityId: created.id,
      afterData: { category: created.category, label: created.label, amountXof: created.amountXof },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    return {
      ...created,
      incurredAt: created.incurredAt.toISOString(),
      createdAt: created.createdAt.toISOString(),
    };
  }

  async deletePlatformExpense(id: string, actor: AuthenticatedUser, meta: RequestMeta) {
    const existing = await this.controlPrisma.platformExpense.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Dépense introuvable.');

    await this.controlPrisma.platformExpense.delete({ where: { id } });

    await this.auditService.recordControl({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PLATFORM_EXPENSE_DELETED',
      entityType: 'PlatformExpense',
      entityId: id,
      beforeData: { category: existing.category, label: existing.label, amountXof: existing.amountXof },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    return { ok: true };
  }

  // --- Support Tickets ---
  async listTickets(user: AuthenticatedUser) {
    const where = user.role === 'SUPER_ADMIN' ? {} : { merchantId: user.merchantId ?? '' };
    const tickets = await this.controlPrisma.supportTicket.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 60,
      include: {
        merchant: { select: { id: true, name: true } },
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    return tickets.map((t) => ({
      ...t,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      messages: t.messages.map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
    }));
  }

  async createTicket(input: any, actor: AuthenticatedUser) {
    if (!actor.merchantId) throw new ForbiddenException('Marchand requis.');
    const seqRows = await this.controlPrisma.$queryRaw<Array<{ nextval: bigint }>>`SELECT nextval('support_ticket_number_seq')`;
    const ticketNumber = `TCK-${String(Number(seqRows[0].nextval)).padStart(5, '0')}`;

    const ticket = await this.controlPrisma.supportTicket.create({
      data: {
        ticketNumber,
        merchantId: actor.merchantId,
        createdByUserId: actor.userId,
        subject: input.subject,
        priority: input.priority || 'INFO',
        status: 'OPEN',
        messages: {
          create: {
            senderUserId: actor.userId,
            senderRole: actor.role,
            senderName: actor.fullName,
            body: input.message,
          },
        },
      },
      include: { messages: true },
    });

    const admins = await this.controlPrisma.user.findMany({
      where: { role: 'SUPER_ADMIN', isActive: true },
      select: { id: true },
    });
    for (const a of admins) {
      await this.notificationsService.create({
        merchantId: actor.merchantId,
        recipientUserId: a.id,
        type: 'PLATFORM',
        priority: input.priority === 'URGENT' ? 'URGENT' : 'WARNING',
        title: `Nouveau ticket ${ticketNumber}`,
        message: `${actor.fullName} : ${input.subject}`,
        targetPath: '/admin/platform',
      });
    }

    return ticket;
  }

  async replyTicket(ticketId: string, body: string, actor: AuthenticatedUser) {
    const ticket = await this.controlPrisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundException('Ticket introuvable.');
    if (actor.role !== 'SUPER_ADMIN' && ticket.merchantId !== actor.merchantId) {
      throw new ForbiddenException('Accès refusé.');
    }

    const msg = await this.controlPrisma.supportTicketMessage.create({
      data: {
        ticketId: ticket.id,
        senderUserId: actor.userId,
        senderRole: actor.role,
        senderName: actor.fullName,
        body,
      },
    });

    await this.controlPrisma.supportTicket.update({
      where: { id: ticket.id },
      data: {
        status: actor.role === 'SUPER_ADMIN' && ticket.status === 'OPEN' ? 'IN_PROGRESS' : ticket.status,
      },
    });

    if (actor.role === 'SUPER_ADMIN') {
      await this.notificationsService.notifyMerchantOwners(ticket.merchantId, {
        type: 'PLATFORM',
        priority: 'INFO',
        title: `Réponse support sur ${ticket.ticketNumber}`,
        message: body.slice(0, 140),
        targetPath: '/owner/settings',
      });
    } else {
      const admins = await this.controlPrisma.user.findMany({
        where: { role: 'SUPER_ADMIN', isActive: true },
        select: { id: true },
      });
      for (const a of admins) {
        await this.notificationsService.create({
          merchantId: ticket.merchantId,
          recipientUserId: a.id,
          type: 'PLATFORM',
          priority: 'WARNING',
          title: `Réponse sur ticket ${ticket.ticketNumber}`,
          message: `${actor.fullName} : ${body.slice(0, 140)}`,
          targetPath: '/admin/platform',
        });
      }
    }

    return msg;
  }

  async updateTicketStatus(ticketId: string, status: string) {
    return this.controlPrisma.supportTicket.update({ where: { id: ticketId }, data: { status } });
  }

  // --- Annonces Plateforme ---
  async listAnnouncements(onlyActiveForRole?: string) {
    const now = new Date();
    const where: Record<string, unknown> = {};
    if (onlyActiveForRole) {
      where.isActive = true;
      where.OR = [{ expiresAt: null }, { expiresAt: { gt: now } }];
      where.targetRole = { in: ['ALL', onlyActiveForRole] };
    }
    const items = await this.controlPrisma.platformAnnouncement.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return items.map((a) => ({
      ...a,
      expiresAt: a.expiresAt?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
    }));
  }

  async createAnnouncement(input: any, actor: AuthenticatedUser) {
    return this.controlPrisma.platformAnnouncement.create({
      data: {
        title: input.title,
        body: input.body,
        priority: input.priority || 'INFO',
        targetRole: input.targetRole || 'ALL',
        isActive: true,
        publishedByUserId: actor.userId,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      },
    });
  }

  async toggleAnnouncement(id: string, isActive: boolean) {
    return this.controlPrisma.platformAnnouncement.update({ where: { id }, data: { isActive } });
  }
}

@ApiTags('Administration Plateforme (Lot 7)')
@ApiBearerAuth()
@Controller()
export class PlatformController {
  constructor(private readonly platformService: PlatformService) {}

  @Public()
  @Get('public/plans')
  @ApiOperation({ summary: 'Grille tarifaire publique configurable (Mois, Année, Vente directe)' })
  listPublicPlans() {
    return this.platformService.listPublicPlans();
  }

  @Get('admin/plans')
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'Lister les formules et tarifs configurés par le Super Admin' })
  listAdminPlans() {
    return this.platformService.listAdminPlans();
  }

  @Put('admin/plans/:code')
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'Configurer le tarif (Par mois, Par année, Vente directe) d’une offre' })
  updatePlanConfig(
    @Param('code') code: string,
    @Body(new ZodValidationPipe(updatePlatformPlanConfigSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.updatePlanConfig(code, body, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Get('admin/subscriptions')
  @Roles('SUPER_ADMIN')
  listSubscriptions() {
    return this.platformService.listSubscriptions();
  }

  @Put('admin/merchants/:merchantId/subscription')
  @Roles('SUPER_ADMIN')
  upsertSubscription(
    @Param('merchantId') merchantId: string,
    @Body(new ZodValidationPipe(upsertSubscriptionSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.upsertSubscription(merchantId, body, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Get('merchant/subscription')
  @Roles('OWNER')
  async mySubscription(@CurrentUser() user: AuthenticatedUser) {
    if (!user.merchantId) throw new ForbiddenException('Marchand manquant.');
    const [subscription, payments, overview] = await Promise.all([
      this.platformService.getOrInitSubscription(user.merchantId),
      this.platformService.listPlatformPayments(user.merchantId),
      this.platformService.getRenewalOverview(user.merchantId),
    ]);
    return { subscription, payments, ...overview };
  }

  // Autorisé même compte suspendu : c'est le seul moyen pour le propriétaire de se réactiver.
  @Post('merchant/subscription/renew')
  @Roles('OWNER')
  @AllowSuspendedWrite()
  @ApiOperation({ summary: 'Demander l’activation / le renouvellement (référence de transfert obligatoire)' })
  requestRenewal(
    @Body(new ZodValidationPipe(requestSubscriptionRenewalSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.requestRenewal(body, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Post('merchant/subscription/cancel')
  @Roles('OWNER')
  @AllowSuspendedWrite()
  @ApiOperation({ summary: 'Résilier son abonnement (remboursable durant la semaine d’essai de 7 jours)' })
  cancelMySubscription(
    @Body(new ZodValidationPipe(cancelSubscriptionSchema)) body: { reason?: string; refundPhone?: string },
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.cancelMySubscription(body, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Get('admin/refund-requests')
  @Roles('SUPER_ADMIN')
  listRefundRequests() {
    return this.platformService.listRefundRequests();
  }

  @Post('admin/refund-requests/:merchantId/confirm')
  @Roles('SUPER_ADMIN')
  confirmRefund(
    @Param('merchantId') merchantId: string,
    @Body(new ZodValidationPipe(confirmSubscriptionRefundSchema)) body: { refundReference: string },
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.confirmSubscriptionRefund(merchantId, body.refundReference, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Get('admin/finances')
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'Tableau financier complet du Super Admin (gains, commissions, remboursements, domaine & serveur)' })
  getPlatformFinances() {
    return this.platformService.getPlatformFinances();
  }

  @Post('admin/finances/expenses')
  @Roles('SUPER_ADMIN')
  createPlatformExpense(
    @Body(new ZodValidationPipe(createPlatformExpenseSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.createPlatformExpense(body, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Delete('admin/finances/expenses/:id')
  @Roles('SUPER_ADMIN')
  deletePlatformExpense(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.deletePlatformExpense(id, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Get('admin/renewal-requests')
  @Roles('SUPER_ADMIN')
  listRenewalRequests(@Query('status') status?: string) {
    return this.platformService.listRenewalRequests(status);
  }

  @Post('admin/renewal-requests/:id/approve')
  @Roles('SUPER_ADMIN')
  approveRenewal(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewSubscriptionRenewalSchema)) body: { note?: string },
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.approveRenewal(id, body.note, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Post('admin/renewal-requests/:id/reject')
  @Roles('SUPER_ADMIN')
  rejectRenewal(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewSubscriptionRenewalSchema)) body: { note?: string },
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.rejectRenewal(id, body.note, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Post('admin/renewal-requests/:id/confirm-auto')
  @Roles('SUPER_ADMIN')
  confirmAutoRenewal(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviewSubscriptionRenewalSchema)) body: { note?: string },
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.confirmAutoRenewal(id, body.note, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Post('admin/renewal-requests/:id/flag-fraud')
  @Roles('SUPER_ADMIN')
  flagFraudRenewal(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(flagFraudRenewalSchema)) body: { note: string },
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.flagFraudRenewal(id, body.note, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Get('admin/platform-payments')
  @Roles('SUPER_ADMIN')
  listPlatformPayments() {
    return this.platformService.listPlatformPayments();
  }

  @Post('admin/platform-payments')
  @Roles('SUPER_ADMIN')
  recordPlatformPayment(
    @Body(new ZodValidationPipe(recordPlatformPaymentSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithAuth,
  ) {
    return this.platformService.recordPlatformPayment(body, user, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Get('support/tickets')
  @Roles('SUPER_ADMIN', 'OWNER')
  listTickets(@CurrentUser() user: AuthenticatedUser) {
    return this.platformService.listTickets(user);
  }

  @Post('support/tickets')
  @Roles('OWNER')
  createTicket(
    @Body(new ZodValidationPipe(createSupportTicketSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.platformService.createTicket(body, user);
  }

  @Post('support/tickets/:ticketId/reply')
  @Roles('SUPER_ADMIN', 'OWNER')
  replyTicket(
    @Param('ticketId') ticketId: string,
    @Body(new ZodValidationPipe(replySupportTicketSchema)) body: { body: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.platformService.replyTicket(ticketId, body.body, user);
  }

  @Patch('support/tickets/:ticketId/status')
  @Roles('SUPER_ADMIN')
  updateTicketStatus(
    @Param('ticketId') ticketId: string,
    @Body(new ZodValidationPipe(updateSupportTicketStatusSchema)) body: { status: string },
  ) {
    return this.platformService.updateTicketStatus(ticketId, body.status);
  }

  @Get('admin/announcements')
  @Roles('SUPER_ADMIN')
  listAllAnnouncements() {
    return this.platformService.listAnnouncements();
  }

  @Post('admin/announcements')
  @Roles('SUPER_ADMIN')
  createAnnouncement(
    @Body(new ZodValidationPipe(createAnnouncementSchema)) body: any,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.platformService.createAnnouncement(body, user);
  }

  @Patch('admin/announcements/:id')
  @Roles('SUPER_ADMIN')
  toggleAnnouncement(@Param('id') id: string, @Body() body: { isActive: boolean }) {
    return this.platformService.toggleAnnouncement(id, Boolean(body.isActive));
  }

  @Get('announcements/active')
  @Roles('SUPER_ADMIN', 'OWNER', 'AGENT', 'PARTNER')
  @ApiOperation({ summary: 'Annonces de service actives pour le rôle connecté' })
  activeAnnouncements(@CurrentUser() user: AuthenticatedUser) {
    return this.platformService.listAnnouncements(user.role);
  }
}

@Module({
  imports: [PartnersModule],
  controllers: [PlatformController],
  providers: [PlatformService],
  exports: [PlatformService],
})
export class PlatformModule {}
