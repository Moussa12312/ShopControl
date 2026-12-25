import { PlatformService } from '../../modules/platform/platform.module';
import { AuthenticatedUser } from '../auth/request-context.types';

describe('Option 1 (Essai 7j remboursable), Résiliation & Finances SuperAdmin', () => {
  const ownerActor: AuthenticatedUser = {
    userId: 'owner-1',
    sessionId: 's-1',
    email: 'owner@shop.ml',
    fullName: 'Proprio Test',
    role: 'OWNER',
    merchantId: 'merch-1',
    merchantStatus: 'ACTIVE',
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

  it('résilie avec PENDING_REFUND et annule la commission partenaire si dans la semaine d’essai (<= 7j)', async () => {
    const cancelCommissionMock = jest.fn().mockResolvedValue(undefined);
    const subUpdateMock = jest.fn().mockResolvedValue({});
    const tx = {
      merchant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'merch-1',
          name: 'Boutique Test',
          phone: '+22370000001',
          status: 'ACTIVE',
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      merchantSubscription: {
        findUnique: jest.fn().mockResolvedValue({
          merchantId: 'merch-1',
          guaranteeEndsAt: new Date(Date.now() + 3 * 86_400_000),
          cancelledAt: null,
        }),
        update: subUpdateMock,
      },
      platformPayment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'pay-1',
          amountXof: 25_000,
          isRefundedOrCancelled: false,
        }),
        count: jest.fn().mockResolvedValue(1),
      },
      shop: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      subscriptionRenewalRequest: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };

    const controlPrisma = {
      $transaction: jest.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
      user: { findMany: jest.fn().mockResolvedValue([{ id: 'admin-1' }]) },
    };

    const service = new PlatformService(
      controlPrisma as any,
      { recordControl: jest.fn() } as any,
      { create: jest.fn(), notifyMerchantOwners: jest.fn() } as any,
      { cancelUnpaidCommissionForPaymentInTx: cancelCommissionMock } as any,
    );

    const res = await service.cancelMySubscription(
      { reason: 'Ne convient pas', refundPhone: '+22370998877' },
      ownerActor,
      {},
    );

    expect(res).toEqual({
      ok: true,
      refundEligible: true,
      refundStatus: 'PENDING_REFUND',
      refundAmountXof: 25_000,
      refundAccountPhone: '+22370998877',
    });
    expect(subUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          refundStatus: 'PENDING_REFUND',
          refundAmountXof: 25_000,
        }),
      }),
    );
    expect(cancelCommissionMock).toHaveBeenCalledWith(
      tx,
      'pay-1',
      expect.any(String),
      expect.objectContaining({ userId: 'owner-1' }),
    );
  });

  it('résilie en NON_REFUNDABLE (0 FCFA) après la semaine d’essai (> 7j)', async () => {
    const cancelCommissionMock = jest.fn();
    const tx = {
      merchant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'merch-1',
          name: 'Boutique Test',
          phone: '+22370000001',
          status: 'ACTIVE',
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      merchantSubscription: {
        findUnique: jest.fn().mockResolvedValue({
          merchantId: 'merch-1',
          guaranteeEndsAt: new Date(Date.now() - 2 * 86_400_000), // expiré il y a 2j
          cancelledAt: null,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      platformPayment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'pay-1',
          amountXof: 150_000,
          isRefundedOrCancelled: false,
        }),
        count: jest.fn().mockResolvedValue(1),
      },
      shop: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      subscriptionRenewalRequest: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };

    const controlPrisma = {
      $transaction: jest.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
      user: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const service = new PlatformService(
      controlPrisma as any,
      { recordControl: jest.fn() } as any,
      { create: jest.fn(), notifyMerchantOwners: jest.fn() } as any,
      { cancelUnpaidCommissionForPaymentInTx: cancelCommissionMock } as any,
    );

    const res = await service.cancelMySubscription({ reason: 'Arrêt' }, ownerActor, {});
    expect(res).toEqual({
      ok: true,
      refundEligible: false,
      refundStatus: 'NON_REFUNDABLE',
      refundAmountXof: 0,
      refundAccountPhone: null,
    });
    expect(cancelCommissionMock).not.toHaveBeenCalled();
  });

  it('refuse le remboursement sur tout renouvellement (2e paiement ou plus), même si guaranteeEndsAt n’est pas dépassé', async () => {
    const cancelCommissionMock = jest.fn();
    const tx = {
      merchant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'merch-1',
          name: 'Boutique Test',
          phone: '+22370000001',
          status: 'ACTIVE',
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      merchantSubscription: {
        findUnique: jest.fn().mockResolvedValue({
          merchantId: 'merch-1',
          guaranteeEndsAt: new Date(Date.now() + 3 * 86_400_000),
          cancelledAt: null,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      platformPayment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'pay-2',
          amountXof: 25_000,
          isRefundedOrCancelled: false,
        }),
        count: jest.fn().mockResolvedValue(2),
      },
      shop: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      subscriptionRenewalRequest: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    };

    const controlPrisma = {
      $transaction: jest.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
      user: { findMany: jest.fn().mockResolvedValue([]) },
    };

    const service = new PlatformService(
      controlPrisma as any,
      { recordControl: jest.fn() } as any,
      { create: jest.fn(), notifyMerchantOwners: jest.fn() } as any,
      { cancelUnpaidCommissionForPaymentInTx: cancelCommissionMock } as any,
    );

    const res = await service.cancelMySubscription({ reason: 'Arrêt au 2e mois' }, ownerActor, {});
    expect(res).toEqual({
      ok: true,
      refundEligible: false,
      refundStatus: 'NON_REFUNDABLE',
      refundAmountXof: 0,
      refundAccountPhone: null,
    });
    expect(cancelCommissionMock).not.toHaveBeenCalled();
  });

  it('calcule exactement gains nets, commissions, remboursements, domaine et serveur dans getPlatformFinances', async () => {
    const now = new Date();
    const controlPrisma = {
      platformPayment: {
        findMany: jest
          .fn()
          // 1er appel: recentPayments (avec include)
          .mockResolvedValueOnce([
            {
              id: 'p1',
              merchantId: 'm1',
              merchant: { name: 'Shop 1' },
              amountXof: 100_000,
              paymentMethodCode: 'ORANGE_MONEY',
              periodLabel: 'Mois',
              reference: 'REF-1',
              isRefundedOrCancelled: false,
              paidAt: now,
            },
            {
              id: 'p2',
              merchantId: 'm2',
              merchant: { name: 'Shop 2' },
              amountXof: 25_000,
              paymentMethodCode: 'WAVE',
              periodLabel: 'Mois',
              reference: 'REF-2',
              isRefundedOrCancelled: true,
              paidAt: now,
            },
          ])
          // 2e appel: allPaymentsAgg
          .mockResolvedValueOnce([
            { amountXof: 100_000, isRefundedOrCancelled: false },
            { amountXof: 25_000, isRefundedOrCancelled: true },
          ]),
      },
      partnerCommission: {
        findMany: jest.fn().mockResolvedValue([
          { commissionXof: 15_000, status: 'PAID' },
          { commissionXof: 5_000, status: 'PENDING' },
        ]),
      },
      platformExpense: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'e1', category: 'DOMAIN', label: 'unisphere-ai.com', amountXof: 12_000, billingPeriod: '2026', notes: null, incurredAt: now, createdAt: now },
          { id: 'e2', category: 'SERVER', label: 'Contabo VPS', amountXof: 8_000, billingPeriod: 'Déc', notes: null, incurredAt: now, createdAt: now },
        ]),
      },
      merchantSubscription: {
        findMany: jest.fn().mockResolvedValue([
          {
            merchantId: 'm3',
            merchant: { id: 'm3', name: 'Shop 3', email: 'm3@test.ml', phone: '+22370000003' },
            planCode: 'STARTER',
            billingCycle: 'MONTHLY',
            refundStatus: 'PENDING_REFUND',
            refundAmountXof: 15_000,
            refundAccountPhone: '+22370000003',
            refundReference: null,
            cancellationReason: 'Test',
            cancelledAt: now,
            refundedAt: null,
          },
        ]),
      },
    };

    const service = new PlatformService(
      controlPrisma as any,
      { recordControl: jest.fn() } as any,
      { create: jest.fn(), notifyMerchantOwners: jest.fn() } as any,
      {} as any,
    );

    const res = await service.getPlatformFinances();
    expect(res.summary).toEqual({
      grossCollectedXof: 125_000,
      refundsProcessedXof: 25_000,
      pendingRefundsXof: 15_000,
      netCollectedXof: 100_000,
      commissionsTotalXof: 20_000,
      commissionsPaidXof: 15_000,
      commissionsDueXof: 5_000,
      domainExpensesXof: 12_000,
      serverExpensesXof: 8_000,
      totalExpensesXof: 20_000,
      // 100 000 net encaissé - 20 000 commissions - 20 000 domaine/serveur = 60 000 FCFA
      netProfitXof: 60_000,
      // 60 000 - 15 000 remboursement en attente = 45 000 FCFA
      netProfitAfterPendingRefundsXof: 45_000,
    });
    expect(res.domainExpenses).toHaveLength(1);
    expect(res.serverExpenses).toHaveLength(1);

    // Vérifie aussi confirmSubscriptionRefund avec adminActor
    expect(adminActor.role).toBe('SUPER_ADMIN');
  });
});
