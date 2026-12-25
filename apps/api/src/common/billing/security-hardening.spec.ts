import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { createAllPermissions, createDefaultAgentPermissions } from '@shopcontrol/shared';
import {
  assertAgentQuotaAvailable,
  assertShopQuotaAvailable,
} from './subscription-quota.util';
import { AnalyticsService, canReadShopMargins } from '../../modules/analytics/analytics.module';
import { BillingJobsService } from '../../modules/billing/billing-jobs.module';
import { cancelOrderByTokenSchema } from '../../modules/orders/orders.module';
import { PlatformService } from '../../modules/platform/platform.module';
import { AuthenticatedUser } from '../auth/request-context.types';

describe('Durcissement sécurité & quotas SaaS (Quotas, Analytics, Renouvellements)', () => {
  it('bloque la création de boutique au-delà du quota maxShops de l’abonnement', async () => {
    const mockPrisma = {
      shop: { count: jest.fn().mockResolvedValue(1) },
      merchantSubscription: {
        findUnique: jest.fn().mockResolvedValue({
          planCode: 'STARTER',
          maxShops: 1,
          maxAgentsPerShop: 3,
        }),
      },
      platformPlanConfig: { findUnique: jest.fn() },
    };

    await expect(assertShopQuotaAvailable(mockPrisma as any, 'merchant-1')).rejects.toThrow(
      ForbiddenException,
    );

    mockPrisma.shop.count.mockResolvedValue(0);
    await expect(assertShopQuotaAvailable(mockPrisma as any, 'merchant-1')).resolves.toBeUndefined();
  });

  it('bloque la création d’agent au-delà du quota maxAgentsPerShop de l’abonnement', async () => {
    const mockPrisma = {
      userShopAccess: { count: jest.fn().mockResolvedValue(3) },
      merchantSubscription: {
        findUnique: jest.fn().mockResolvedValue({
          planCode: 'STARTER',
          maxShops: 1,
          maxAgentsPerShop: 3,
        }),
      },
      platformPlanConfig: { findUnique: jest.fn() },
    };

    await expect(
      assertAgentQuotaAvailable(mockPrisma as any, 'shop-1', 'merchant-1'),
    ).rejects.toThrow(ForbiddenException);

    mockPrisma.userShopAccess.count.mockResolvedValue(2);
    await expect(
      assertAgentQuotaAvailable(mockPrisma as any, 'shop-1', 'merchant-1'),
    ).resolves.toBeUndefined();
  });

  it('masque cogsXof, grossMarginXof et estimatedNetProfitXof dans Analytics sans finance:read_margins', async () => {
    const agentWithoutMargin: AuthenticatedUser = {
      userId: 'agent-1',
      sessionId: 's1',
      email: 'cashier@shop.ml',
      fullName: 'Caissier',
      role: 'AGENT',
      merchantId: 'merch-1',
      merchantStatus: 'ACTIVE',
      totpEnabled: false,
      shopAccesses: [
        {
          shopId: 'shop-1',
          shopName: 'Boutique Test',
          slug: 'shop-test',
          status: 'ACTIVE',
          dbStatus: 'READY',
          permissions: { ...createDefaultAgentPermissions(), 'finance:read_margins': false },
          maxDiscountPercent: 0,
          maxExpenseAmountXof: 0,
        },
      ],
    };
    const agentWithMargin: AuthenticatedUser = {
      ...agentWithoutMargin,
      shopAccesses: [
        {
          ...agentWithoutMargin.shopAccesses[0],
          permissions: createAllPermissions(),
        },
      ],
    };

    expect(canReadShopMargins(agentWithoutMargin, 'shop-1')).toBe(false);
    expect(canReadShopMargins(agentWithMargin, 'shop-1')).toBe(true);

    const mockControl = {
      shop: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 'shop-1',
          name: 'Boutique Test',
          slug: 'shop-test',
          status: 'ACTIVE',
          dbName: 'db_shop_1',
          dbStatus: 'PROVISIONING',
          currency: 'XOF',
        }),
      },
    };
    const service = new AnalyticsService(mockControl as any, {} as any);

    const resRestricted = await service.getShopAnalytics('shop-1', 'today', undefined, false);
    expect(resRestricted.kpis).not.toHaveProperty('cogsXof');
    expect(resRestricted.kpis).not.toHaveProperty('grossMarginXof');
    expect(resRestricted.kpis).not.toHaveProperty('estimatedNetProfitXof');

    const resAuthorized = await service.getShopAnalytics('shop-1', 'today', undefined, true);
    expect(resAuthorized.kpis).toHaveProperty('cogsXof');
    expect(resAuthorized.kpis).toHaveProperty('grossMarginXof');
    expect(resAuthorized.kpis).toHaveProperty('estimatedNetProfitXof');
  });

  it('empêche une double approbation concurrente dans approveRenewal via claim atomique (count === 1)', async () => {
    let currentStatus = 'PENDING';
    const tx = {
      subscriptionRenewalRequest: {
        findUnique: jest.fn(async () => ({
          id: 'req-1',
          merchantId: 'merch-1',
          planCode: 'PRO',
          billingCycle: 'MONTHLY',
          amountXof: 25000,
          paymentMethodCode: 'ORANGE_MONEY',
          reference: 'OM-123',
          status: currentStatus,
        })),
        updateMany: jest.fn(async ({ where }: any) => {
          if (where.status === 'PENDING' && currentStatus === 'PENDING') {
            currentStatus = 'APPROVED';
            return { count: 1 };
          }
          return { count: 0 };
        }),
      },
      merchantSubscription: {
        findUnique: jest.fn(async () => ({
          merchantId: 'merch-1',
          currentPeriodEnd: new Date(Date.now() + 86_400_000),
        })),
        update: jest.fn(async () => ({})),
      },
      platformPlanConfig: {
        findUnique: jest.fn(async () => ({
          code: 'PRO',
          monthlyPriceXof: 25000,
          trialDays: 7,
          maxShops: 5,
          maxAgentsPerShop: 10,
        })),
      },
      platformPayment: {
        count: jest.fn(async () => 0),
        create: jest.fn(async () => ({ id: 'pay-1' })),
      },
      shop: {
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      merchant: {
        update: jest.fn(async () => ({})),
      },
    };

    const controlPrisma = {
      $transaction: jest.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
    };
    const service = new PlatformService(
      controlPrisma as any,
      { recordControl: jest.fn() } as any,
      { notifyMerchantOwners: jest.fn() } as any,
      { creditCommissionForPayment: jest.fn() } as any,
    );

    const adminActor: AuthenticatedUser = {
      userId: 'admin-1',
      sessionId: 's-admin',
      email: 'admin@shopcontrol.ml',
      fullName: 'Super Admin',
      role: 'SUPER_ADMIN',
      merchantId: null,
      merchantStatus: null,
      totpEnabled: false,
      shopAccesses: [],
    };

    await expect(service.approveRenewal('req-1', 'OK', adminActor, {})).resolves.toMatchObject({
      ok: true,
    });
    // Une deuxième exécution concurrente trouve claim.count === 0 et échoue proprement
    await expect(service.approveRenewal('req-1', 'OK', adminActor, {})).rejects.toThrow(
      ConflictException,
    );
    expect(tx.platformPayment.create).toHaveBeenCalledTimes(1);
  });

  it('valide token et borne reason à 500 caractères dans cancelOrderByTokenSchema', () => {
    expect(cancelOrderByTokenSchema.safeParse({ token: '' }).success).toBe(false);
    expect(
      cancelOrderByTokenSchema.safeParse({ token: 'tok-123', reason: 'x'.repeat(501) }).success,
    ).toBe(false);
    expect(
      cancelOrderByTokenSchema.safeParse({ token: 'tok-123', reason: 'Changement d’avis' }).success,
    ).toBe(true);
  });

  it('valide le format Orange Money dans requestRenewal, normalise en majuscules et alerte Super Admin avec la date', async () => {
    const notifyCreate = jest.fn(async () => ({}));
    const reqCreate = jest.fn(async ({ data }: any) => ({
      id: 'ren-1',
      ...data,
      createdAt: new Date('2026-12-25T10:00:00.000Z'),
    }));

    const controlPrisma = {
      merchantSubscription: {
        findUnique: jest.fn(async () => ({
          id: 'sub-1',
          merchantId: 'merch-1',
          planCode: 'PRO',
          billingCycle: 'MONTHLY',
          currentPeriodStart: new Date('2026-12-01T00:00:00.000Z'),
          currentPeriodEnd: new Date('2027-01-01T00:00:00.000Z'),
          trialEndsAt: null,
          guaranteeEndsAt: null,
          cancelledAt: null,
          refundedAt: null,
          createdAt: new Date('2026-12-01T00:00:00.000Z'),
          updatedAt: new Date('2026-12-01T00:00:00.000Z'),
        })),
      },
      platformPlanConfig: {
        count: jest.fn(async () => 1),
        findUnique: jest.fn(async () => ({
          code: 'PRO',
          isActive: true,
          allowMonthly: true,
          allowYearly: true,
          allowDirectSale: true,
          monthlyPriceXof: 25000,
          yearlyPriceXof: 250000,
          directSalePriceXof: 600000,
        })),
      },
      subscriptionRenewalRequest: {
        findFirst: jest.fn(async () => null),
        create: reqCreate,
      },
      platformPayment: {
        findFirst: jest.fn(async () => null),
      },
      merchant: {
        findUnique: jest.fn(async () => ({ defaultTimezone: 'Africa/Bamako' })),
      },
      user: {
        findMany: jest.fn(async () => [{ id: 'admin-1' }]),
      },
    };

    const service = new PlatformService(
      controlPrisma as any,
      { recordControl: jest.fn() } as any,
      { create: notifyCreate } as any,
      { creditCommissionForPayment: jest.fn() } as any,
    );

    const ownerActor: AuthenticatedUser = {
      userId: 'owner-1',
      sessionId: 's-owner',
      email: 'owner@shop.ml',
      fullName: 'Oumar Koné',
      role: 'OWNER',
      merchantId: 'merch-1',
      merchantStatus: 'ACTIVE',
      totpEnabled: false,
      shopAccesses: [],
    };

    await expect(
      service.requestRenewal(
        { billingCycle: 'MONTHLY', paymentMethodCode: 'CASH', reference: '123456' },
        ownerActor,
        {},
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.requestRenewal(
        { billingCycle: 'MONTHLY', paymentMethodCode: 'WAVE', reference: 'W-92837' },
        ownerActor,
        {},
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.requestRenewal(
        { billingCycle: 'MONTHLY', paymentMethodCode: 'ORANGE_MONEY', reference: 'FAUSSE-REF' },
        ownerActor,
        {},
      ),
    ).rejects.toThrow(BadRequestException);

    await service.requestRenewal(
      {
        billingCycle: 'MONTHLY',
        paymentMethodCode: 'WAVE',
        reference: 'txwyxyg6uukgcr3fb',
      },
      ownerActor,
      {},
    );
    expect(reqCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          paymentMethodCode: 'WAVE',
          reference: 'TXWYXYG6UUKGCR3FB',
        }),
      }),
    );

    await service.requestRenewal(
      {
        billingCycle: 'MONTHLY',
        paymentMethodCode: 'ORANGE_MONEY',
        reference: 'sm261205.0831.b20963',
      },
      ownerActor,
      {},
    );

    expect(reqCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          paymentMethodCode: 'ORANGE_MONEY',
          reference: 'SM261205.0831.B20963',
        }),
      }),
    );
    expect(notifyCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: 'admin-1',
        priority: 'URGENT',
        message: expect.stringContaining('05/12/2026 à 08:31'),
      }),
    );
  });

  it('active automatiquement si la référence Orange Money date de <= 45 min, et révoque tout sur flagFraudRenewal', async () => {
    const tenMinAgo = new Date(Date.now() - 10 * 60_000);
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Bamako',
      year: '2-digit',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const parts = fmt.formatToParts(tenMinAgo);
    const p = (t: string) => parts.find((x) => x.type === t)?.value ?? '00';
    const recentOmRef = `PP${p('year')}${p('month')}${p('day')}.${p('hour')}${p('minute')}.B20963`;

    const reqCreate = jest.fn(async ({ data }: any) => ({
      id: 'ren-auto-1',
      ...data,
      createdAt: new Date(),
    }));
    const paymentCreate = jest.fn(async ({ data }: any) => ({ id: 'pay-auto-1', ...data }));
    const creditCommission = jest.fn(async () => ({}));
    const notifyCreate = jest.fn(async () => ({}));
    const notifyOwners = jest.fn(async () => ({}));
    const cancelCommissionTx = jest.fn(async () => ({}));
    const merchantUpdate = jest.fn(async () => ({}));
    const shopUpdateMany = jest.fn(async () => ({ count: 1 }));
    const subUpdateMany = jest.fn(async () => ({ count: 1 }));

    const tx = {
      subscriptionRenewalRequest: {
        create: reqCreate,
        findUnique: jest.fn(async () => ({
          id: 'ren-auto-1',
          merchantId: 'merch-1',
          amountXof: 25_000,
          reference: recentOmRef,
          status: 'AUTO_APPROVED',
        })),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      merchantSubscription: {
        findUnique: jest.fn(async () => ({
          merchantId: 'merch-1',
          planCode: 'PRO',
          currentPeriodStart: new Date(Date.now() - 31 * 86_400_000),
          currentPeriodEnd: new Date(Date.now() - 86_400_000),
          trialEndsAt: null,
          guaranteeEndsAt: null,
          cancelledAt: null,
          refundedAt: null,
          updatedAt: new Date(Date.now() - 31 * 86_400_000),
        })),
        update: jest.fn(async () => ({})),
        updateMany: subUpdateMany,
      },
      platformPlanConfig: {
        findUnique: jest.fn(async () => ({
          code: 'PRO',
          monthlyPriceXof: 25_000,
          trialDays: 7,
          maxShops: 5,
          maxAgentsPerShop: 10,
        })),
      },
      platformPayment: {
        count: jest.fn(async () => 0),
        create: paymentCreate,
        findFirst: jest.fn(async () => ({ id: 'pay-auto-1', merchantId: 'merch-1', reference: recentOmRef })),
      },
      merchant: { update: merchantUpdate },
      shop: { updateMany: shopUpdateMany },
    };

    const controlPrisma = {
      $transaction: jest.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
      merchantSubscription: {
        findUnique: tx.merchantSubscription.findUnique,
      },
      platformPlanConfig: {
        count: jest.fn(async () => 1),
        findUnique: jest.fn(async () => ({
          code: 'PRO',
          isActive: true,
          allowMonthly: true,
          allowYearly: true,
          allowDirectSale: true,
          monthlyPriceXof: 25_000,
          yearlyPriceXof: 250_000,
          directSalePriceXof: 600_000,
        })),
      },
      subscriptionRenewalRequest: {
        findFirst: jest.fn(async () => null),
        findUnique: tx.subscriptionRenewalRequest.findUnique,
        updateMany: tx.subscriptionRenewalRequest.updateMany,
      },
      platformPayment: {
        findFirst: jest.fn(async () => null),
      },
      merchant: {
        findUnique: jest.fn(async () => ({ defaultTimezone: 'Africa/Bamako' })),
      },
      user: {
        findMany: jest.fn(async () => [{ id: 'admin-1' }]),
      },
    };

    const service = new PlatformService(
      controlPrisma as any,
      { recordControl: jest.fn() } as any,
      { create: notifyCreate, notifyMerchantOwners: notifyOwners } as any,
      {
        creditCommissionForPayment: creditCommission,
        cancelUnpaidCommissionForPaymentInTx: cancelCommissionTx,
      } as any,
    );

    const ownerActor: AuthenticatedUser = {
      userId: 'owner-1',
      sessionId: 's-owner',
      email: 'owner@shop.ml',
      fullName: 'Oumar Koné',
      role: 'OWNER',
      merchantId: 'merch-1',
      merchantStatus: 'SUSPENDED',
      totpEnabled: false,
      shopAccesses: [],
    };
    const adminActor: AuthenticatedUser = {
      userId: 'admin-1',
      sessionId: 's-admin',
      email: 'admin@shopcontrol.ml',
      fullName: 'Super Admin',
      role: 'SUPER_ADMIN',
      merchantId: null,
      merchantStatus: null,
      totpEnabled: false,
      shopAccesses: [],
    };

    const autoRes = await service.requestRenewal(
      { billingCycle: 'MONTHLY', paymentMethodCode: 'ORANGE_MONEY', reference: recentOmRef },
      ownerActor,
      {},
    );
    expect(autoRes.autoActivated).toBe(true);
    expect(reqCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'AUTO_APPROVED' }),
      }),
    );
    expect(paymentCreate).toHaveBeenCalledTimes(1);
    expect(creditCommission).toHaveBeenCalledTimes(1);
    expect(notifyCreate).toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.stringContaining('Paiement auto activé') }),
    );

    await service.confirmAutoRenewal('ren-auto-1', 'SMS reçu', adminActor, {});

    await service.flagFraudRenewal('ren-auto-1', 'SMS Orange Money introuvable sur notre téléphone', adminActor, {});
    expect(cancelCommissionTx).toHaveBeenCalledWith(
      tx,
      'pay-auto-1',
      expect.stringContaining('SMS Orange Money introuvable'),
      { userId: 'admin-1', role: 'SUPER_ADMIN' },
    );
    expect(merchantUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'merch-1' },
        data: expect.objectContaining({
          status: 'SUSPENDED',
          statusReason: 'SMS Orange Money introuvable sur notre téléphone',
        }),
      }),
    );
    expect(shopUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'SUSPENDED' }),
      }),
    );
    expect(subUpdateMany).toHaveBeenCalledTimes(1);
  });

  it('applique la grâce de 4 jours puis suspend immédiatement tout compte impayé au-delà de 4 jours', async () => {
    const now = Date.now();
    const dayMs = 86_400_000;
    const merchantUpdate = jest.fn(async () => ({}));

    const controlPrisma = {
      merchantSubscription: {
        findMany: jest.fn(async () => [
          {
            merchantId: 'merch-grace',
            trialEndsAt: null,
            currentPeriodEnd: new Date(now - 2 * dayMs),
            autoSuspendGraceDays: 4,
            merchant: { id: 'merch-grace', status: 'ACTIVE', gracePeriodEndsAt: null },
          },
          {
            merchantId: 'merch-overdue',
            trialEndsAt: null,
            currentPeriodEnd: new Date(now - 5 * dayMs),
            autoSuspendGraceDays: 4,
            merchant: { id: 'merch-overdue', status: 'ACTIVE', gracePeriodEndsAt: null },
          },
        ]),
      },
      merchant: {
        update: merchantUpdate,
        findMany: jest.fn(async () => [{ id: 'merch-orphan-overdue' }]),
      },
      notification: {
        findFirst: jest.fn(async () => null),
      },
    };

    const jobs = new BillingJobsService(
      controlPrisma as any,
      {} as any,
      { notifyMerchantOwners: jest.fn(async () => ({})) } as any,
      {} as any,
    );

    await jobs.runSubscriptionLifecycle();

    expect(merchantUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'merch-grace' },
        data: expect.objectContaining({ status: 'PAST_DUE' }),
      }),
    );
    expect(merchantUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'merch-overdue' },
        data: expect.objectContaining({ status: 'SUSPENDED' }),
      }),
    );
    expect(merchantUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'merch-orphan-overdue' },
        data: expect.objectContaining({ status: 'SUSPENDED' }),
      }),
    );
  });

  it('bloque l’activation auto si le SMS complet mentionne un autre montant ou si c’est un dépôt externe', async () => {
    const fiveMinAgo = new Date(Date.now() - 5 * 60_000);
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Bamako',
      year: '2-digit',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const parts = fmt.formatToParts(fiveMinAgo);
    const p = (t: string) => parts.find((x) => x.type === t)?.value ?? '00';
    const freshRef = `PP${p('year')}${p('month')}${p('day')}.${p('hour')}${p('minute')}.B20963`;
    const mismatchSms = `Transfert de 1 000 F reussi vers 70000000. ID transaction : ${freshRef}. Nouveau solde: 5 000 F.`;

    const reqCreate = jest.fn(async ({ data }: any) => ({
      id: 'ren-pending-1',
      ...data,
      createdAt: new Date(),
    }));
    const notifyCreate = jest.fn(async () => ({}));

    const controlPrisma = {
      merchantSubscription: {
        findUnique: jest.fn(async () => ({
          merchantId: 'merch-1',
          planCode: 'PRO',
          currentPeriodStart: new Date(Date.now() - 31 * 86_400_000),
          currentPeriodEnd: new Date(Date.now() - 86_400_000),
          trialEndsAt: null,
          guaranteeEndsAt: null,
          cancelledAt: null,
          refundedAt: null,
          updatedAt: new Date(Date.now() - 31 * 86_400_000),
        })),
      },
      platformPlanConfig: {
        count: jest.fn(async () => 1),
        findUnique: jest.fn(async () => ({
          code: 'PRO',
          isActive: true,
          allowMonthly: true,
          allowYearly: true,
          allowDirectSale: true,
          monthlyPriceXof: 25_000,
          yearlyPriceXof: 250_000,
          directSalePriceXof: 600_000,
        })),
      },
      subscriptionRenewalRequest: {
        findFirst: jest.fn(async () => null),
        create: reqCreate,
      },
      platformPayment: {
        findFirst: jest.fn(async () => null),
      },
      merchant: {
        findUnique: jest.fn(async () => ({ defaultTimezone: 'Africa/Bamako' })),
      },
      user: {
        findMany: jest.fn(async () => [{ id: 'admin-1' }]),
      },
    };

    const service = new PlatformService(
      controlPrisma as any,
      { recordControl: jest.fn() } as any,
      { create: notifyCreate } as any,
      { creditCommissionForPayment: jest.fn() } as any,
    );

    const ownerActor: AuthenticatedUser = {
      userId: 'owner-1',
      sessionId: 's-owner',
      email: 'owner@shop.ml',
      fullName: 'Oumar Koné',
      role: 'OWNER',
      merchantId: 'merch-1',
      merchantStatus: 'SUSPENDED',
      totpEnabled: false,
      shopAccesses: [],
    };

    const resMismatch = await service.requestRenewal(
      {
        billingCycle: 'MONTHLY',
        paymentMethodCode: 'ORANGE_MONEY',
        paymentProofText: mismatchSms,
      },
      ownerActor,
      {},
    );
    expect(resMismatch.autoActivated).toBe(false);
    expect(notifyCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        priority: 'URGENT',
        message: expect.stringMatching(/1[\s\u00a0\u202f]000 F/),
      }),
    );

    const resExt = await service.requestRenewal(
      {
        billingCycle: 'MONTHLY',
        paymentMethodCode: 'ORANGE_MONEY',
        reference: 'KIOSK-88221',
        isExternalPayment: true,
      },
      ownerActor,
      {},
    );
    expect(resExt.autoActivated).toBe(false);
    expect(reqCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          reference: 'KIOSK-88221',
          isExternalPayment: true,
        }),
      }),
    );
  });
});
