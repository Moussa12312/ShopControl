import { ForbiddenException } from '@nestjs/common';
import {
  generateNumericTemporaryPassword,
  normalizePhoneDigits,
  PartnersService,
} from './partners.module';

function createMockControlPrisma(overrides: Record<string, any> = {}) {
  const prisma: any = {
    partnerProgramSettings: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'DEFAULT',
        commissionRateBps: 2000,
        minWithdrawalXof: 10_000,
        commissionHoldDays: 0,
        processingDelayLabel: '48 à 72 heures ouvrables',
        isRegistrationOpen: true,
      }),
      upsert: jest.fn(),
    },
    platformPayment: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    partnerCommission: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
    partnerWithdrawal: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    partnerWallet: {
      upsert: jest.fn().mockResolvedValue({
        pendingBalanceXof: 0,
        availableBalanceXof: 3000,
        withdrawingBalanceXof: 0,
        paidTotalXof: 0,
        lifetimeEarnedXof: 3000,
      }),
    },
    partnerReferral: {
      findUnique: jest.fn(),
    },
    partner: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    partnerAuditLog: {
      create: jest.fn().mockResolvedValue({ id: 'log-1' }),
    },
    $transaction: jest.fn(async (cb: (tx: any) => Promise<any>) => cb(prisma)),
    ...overrides,
  };
  return prisma;
}

describe('PartnersService — Règles commerciales et sécurité Programme Partenaires', () => {
  it('génère un mot de passe provisoire strictement numérique (0–9) de longueur demandée', () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateNumericTemporaryPassword(8);
      expect(code).toMatch(/^[0-9]{8}$/);
    }
    expect(generateNumericTemporaryPassword(6)).toMatch(/^[0-9]{6}$/);
    expect(normalizePhoneDigits('+223 70-11-22-33')).toBe('22370112233');
  });

  it('crédite exactement 20 % en statut AVAILABLE (Option A) sur un paiement validé et marque DIRECT_SALE unique', async () => {
    const prisma = createMockControlPrisma();
    prisma.platformPayment.findUnique.mockResolvedValue({
      id: 'pay-1',
      merchantId: 'merch-1',
      amountXof: 350_000,
      isRefundedOrCancelled: false,
      merchant: {
        name: 'Quincaillerie Sahel',
        users: [{ id: 'owner-1', email: 'client@sahel.ml', phone: '+22379000001' }],
        subscription: { planCode: 'STARTER', billingCycle: 'DIRECT_SALE' },
      },
    });
    prisma.partnerCommission.findUnique.mockResolvedValue(null);
    prisma.partnerReferral.findUnique.mockResolvedValue({
      id: 'ref-1',
      status: 'ACTIVE',
      partner: {
        id: 'prt-1',
        userId: 'user-prt-1',
        email: 'partenaire@shopcontrol.ml',
        phone: '+22370000009',
        status: 'ACTIVE',
      },
    });
    prisma.partnerCommission.create.mockImplementation(async ({ data }: any) => ({
      id: 'com-1',
      ...data,
    }));
    prisma.partnerCommission.findMany.mockResolvedValue([
      { id: 'com-1', commissionXof: 70_000, status: 'AVAILABLE', paidAt: null },
    ]);

    const notifications = { create: jest.fn().mockResolvedValue(undefined) };
    const service = new PartnersService(prisma, {} as any, notifications as any);

    const created = await service.creditCommissionForPayment('pay-1');

    expect(created).not.toBeNull();
    expect(created!.commissionXof).toBe(70_000);
    expect(created!.status).toBe('AVAILABLE');
    expect(created!.isDirectSaleOneTime).toBe(true);
    expect(notifications.create).toHaveBeenCalledTimes(1);
  });

  it('garantit l’idempotence si une commission existe déjà pour ce PlatformPayment', async () => {
    const prisma = createMockControlPrisma();
    const existingCommission = { id: 'com-existing', commissionXof: 3000, status: 'AVAILABLE' };
    prisma.platformPayment.findUnique.mockResolvedValue({
      id: 'pay-dup',
      merchantId: 'merch-1',
      amountXof: 15_000,
      isRefundedOrCancelled: false,
      merchant: { name: 'Boutique A', users: [], subscription: null },
    });
    prisma.partnerCommission.findUnique.mockResolvedValue(existingCommission);

    const service = new PartnersService(prisma, {} as any, { create: jest.fn() } as any);
    const result = await service.creditCommissionForPayment('pay-dup');

    expect(result).toBe(existingCommission);
    expect(prisma.partnerCommission.create).not.toHaveBeenCalled();
  });

  it('bloque toute commission en cas d’auto-achat du partenaire (même téléphone ou e-mail)', async () => {
    const prisma = createMockControlPrisma();
    prisma.platformPayment.findUnique.mockResolvedValue({
      id: 'pay-self',
      merchantId: 'merch-self',
      amountXof: 15_000,
      isRefundedOrCancelled: false,
      merchant: {
        name: 'Ma Propre Boutique',
        users: [{ id: 'other-id', email: 'autre@mail.com', phone: '+223 70 11 22 33' }],
        subscription: { planCode: 'STARTER', billingCycle: 'MONTHLY' },
      },
    });
    prisma.partnerCommission.findUnique.mockResolvedValue(null);
    prisma.partnerReferral.findUnique.mockResolvedValue({
      id: 'ref-self',
      status: 'ACTIVE',
      partner: {
        id: 'prt-1',
        userId: 'user-prt-1',
        email: 'partenaire@shopcontrol.ml',
        phone: '+22370112233',
        status: 'ACTIVE',
      },
    });

    const service = new PartnersService(prisma, {} as any, { create: jest.fn() } as any);
    const res = await service.creditCommissionForPayment('pay-self');

    expect(res).toBeNull();
    expect(prisma.partnerCommission.create).not.toHaveBeenCalled();
    expect(prisma.partnerAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'SELF_PURCHASE_COMMISSION_BLOCKED' }),
      }),
    );
  });

  it('annule la commission associée lors d’un remboursement ou annulation de paiement client', async () => {
    const prisma = createMockControlPrisma();
    prisma.platformPayment.findUnique.mockResolvedValue({
      id: 'pay-refund',
      partnerCommission: {
        id: 'com-ref',
        partnerId: 'prt-1',
        status: 'AVAILABLE',
        commissionXof: 5000,
      },
    });

    const service = new PartnersService(prisma, {} as any, { create: jest.fn() } as any);
    const res = await service.cancelCommissionForPayment(
      'pay-refund',
      'Remboursement accordé',
      { userId: 'admin-1', role: 'SUPER_ADMIN', email: 'admin@shopcontrol.ml' } as any,
    );

    expect(res).toEqual({ ok: true });
    expect(prisma.platformPayment.update).toHaveBeenCalledWith({
      where: { id: 'pay-refund' },
      data: { isRefundedOrCancelled: true },
    });
    expect(prisma.partnerCommission.update).toHaveBeenCalledWith({
      where: { id: 'com-ref' },
      data: { status: 'CANCELLED', cancelledReason: 'Remboursement accordé', withdrawalId: null },
    });
  });

  it('refuse l’inscription terrain par un partenaire suspendu ou en auto-inscription', async () => {
    const prisma = createMockControlPrisma();
    prisma.partner.findUnique.mockResolvedValueOnce({
      id: 'prt-susp',
      userId: 'u-1',
      status: 'SUSPENDED',
      phone: '+22370000001',
      email: 'p@shop.ml',
    });

    const service = new PartnersService(prisma, {} as any, { create: jest.fn() } as any);
    await expect(
      service.enrollMerchantByPartner(
        { userId: 'u-1', role: 'PARTNER' } as any,
        {
          ownerFullName: 'Client',
          ownerPhone: '+22370000002',
          ownerEmail: '',
          shopName: 'Boutique Test',
          shopType: 'GROCERY',
          city: 'Bamako',
          district: 'Kalaban',
          plannedShopsCount: 1,
          currency: 'XOF',
          defaultTimezone: 'Africa/Bamako',
          planCode: 'STARTER',
          billingCycle: 'MONTHLY',
          subscriptionPaymentMethod: 'ORANGE_MONEY',
          subscriptionPaymentReference: 'PP261226.0800.B20963',
          isExternalPayment: false,
          confirmedByPartner: true,
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);

    prisma.partner.findUnique.mockResolvedValueOnce({
      id: 'prt-act',
      userId: 'u-2',
      status: 'ACTIVE',
      phone: '+22370000001',
      email: 'p@shop.ml',
    });

    await expect(
      service.enrollMerchantByPartner(
        { userId: 'u-2', role: 'PARTNER' } as any,
        {
          ownerFullName: 'Moi Meme',
          ownerPhone: '+223 70 00 00 01',
          ownerEmail: '',
          shopName: 'Ma Boutique',
          shopType: 'GROCERY',
          city: 'Bamako',
          district: 'Kalaban',
          plannedShopsCount: 1,
          currency: 'XOF',
          defaultTimezone: 'Africa/Bamako',
          planCode: 'STARTER',
          billingCycle: 'MONTHLY',
          subscriptionPaymentMethod: 'ORANGE_MONEY',
          subscriptionPaymentReference: 'PP261226.0800.B20963',
          isExternalPayment: false,
          confirmedByPartner: true,
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('exige le dépôt immédiat avec référence lors d’une inscription partenaire et active auto si Orange Money <= 45 min', async () => {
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
    const freshOmRef = `PP${p('year')}${p('month')}${p('day')}.${p('hour')}${p('minute')}.B20963`;

    const merchantCreate = jest.fn(async ({ data }: any) => ({ id: 'merch-new', ...data }));
    const renewalCreate = jest.fn(async ({ data }: any) => ({ id: 'ren-new', ...data }));
    const paymentCreate = jest.fn(async ({ data }: any) => ({ id: 'pay-new', ...data }));
    const prisma = createMockControlPrisma({
      merchant: {
        findMany: jest.fn().mockResolvedValue([]),
        create: merchantCreate,
      },
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([{ id: 'admin-1' }]),
        create: jest.fn(async ({ data }: any) => ({ id: 'owner-new', ...data })),
      },
      platformPlanConfig: {
        findUnique: jest.fn().mockResolvedValue({
          code: 'STARTER',
          monthlyPriceXof: 15_000,
          yearlyPriceXof: 150_000,
          directSalePriceXof: 350_000,
          trialDays: 7,
          maxShops: 1,
          maxAgentsPerShop: 3,
        }),
      },
      merchantSubscription: { create: jest.fn().mockResolvedValue({}) },
      subscriptionRenewalRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: renewalCreate,
      },
      platformPayment: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue({
          id: 'pay-new',
          merchantId: 'merch-new',
          amountXof: 15_000,
          paymentMethodCode: 'ORANGE_MONEY',
          isRefundedOrCancelled: false,
          paidAt: tenMinAgo,
          merchant: {
            name: 'Boutique Terrain',
            users: [{ id: 'owner-new', email: 'aminata@terrain.ml', phone: '+22376998877' }],
            subscription: { planCode: 'STARTER', billingCycle: 'MONTHLY' },
          },
        }),
        create: paymentCreate,
      },
      partnerCommission: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(async ({ data }: any) => ({ id: 'com-new', ...data })),
        update: jest.fn(),
      },
      partnerReferral: {
        create: jest.fn(async ({ data }: any) => ({ id: 'ref-new', ...data })),
        findUnique: jest.fn().mockResolvedValue({
          id: 'ref-new',
          partnerId: 'prt-act',
          merchantId: 'merch-new',
          status: 'ACTIVE',
          partner: {
            id: 'prt-act',
            userId: 'u-2',
            email: 'p@shop.ml',
            phone: '+22370000001',
            status: 'ACTIVE',
          },
        }),
      },
    });
    prisma.partner.findUnique.mockResolvedValue({
      id: 'prt-act',
      userId: 'u-2',
      partnerCode: 'SC-PRT-ACT1',
      fullName: 'Ibrahima Keita',
      status: 'ACTIVE',
      phone: '+22370000001',
      email: 'p@shop.ml',
    });

    const shopsService = {
      createShopForMerchant: jest.fn().mockResolvedValue({
        id: 'shop-new',
        name: 'Boutique Terrain',
        slug: 'boutique-terrain',
      }),
    };
    const service = new PartnersService(prisma, shopsService as any, { create: jest.fn() } as any);

    const res = await service.enrollMerchantByPartner(
      { userId: 'u-2', role: 'PARTNER' } as any,
      {
        ownerFullName: 'Aminata Coulibaly',
        ownerPhone: '+22376998877',
        ownerEmail: '',
        shopName: 'Boutique Terrain',
        shopType: 'GROCERY',
        city: 'Bamako',
        district: 'Badalabougou',
        plannedShopsCount: 1,
        currency: 'XOF',
        defaultTimezone: 'Africa/Bamako',
        planCode: 'STARTER',
        billingCycle: 'MONTHLY',
        subscriptionPaymentMethod: 'ORANGE_MONEY',
        subscriptionPaymentReference: freshOmRef,
        isExternalPayment: false,
        confirmedByPartner: true,
      },
      {},
    );

    expect(res.autoActivated).toBe(true);
    expect(res.merchantStatus).toBe('ACTIVE');
    expect(res.paymentReference).toBe(freshOmRef);
    expect(merchantCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'ACTIVE' }) }),
    );
    expect(renewalCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'AUTO_APPROVED' }) }),
    );
    expect(paymentCreate).toHaveBeenCalledTimes(1);
    expect(prisma.partnerCommission.create).toHaveBeenCalledTimes(1);
  });

  it('permet d’enregistrer les coordonnées de paiement sans pièce d’identité ni photo', async () => {
    const prisma = createMockControlPrisma();
    prisma.partner.findUnique.mockResolvedValue({
      id: 'prt-nokyc',
      userId: 'u-nokyc',
      partnerCode: 'SC-PRT-TEST01',
      fullName: 'Sidy Diallo',
      status: 'ACTIVE',
      kycStatus: 'NOT_SUBMITTED',
      kycIdType: null,
      kycIdNumber: null,
      kycDocumentUrl: null,
      kycBackUrl: null,
      kycSubmittedAt: null,
      kycRejectionReason: null,
    });
    prisma.partner.update.mockResolvedValue({
      id: 'prt-nokyc',
      kycStatus: 'NOT_SUBMITTED',
    });

    const notifications = { create: jest.fn() };
    const service = new PartnersService(prisma, {} as any, notifications as any);
    const res = await service.submitKyc(
      { userId: 'u-nokyc', role: 'PARTNER' } as any,
      {
        idType: null,
        idNumber: null,
        idDocumentUrl: null,
        idBackUrl: null,
        payoutMethodCode: 'ORANGE_MONEY',
        payoutAccountName: 'Sidy Diallo',
        payoutAccountNumber: '+22370112233',
      },
      {},
    );

    expect(res).toEqual({ ok: true, kycStatus: 'NOT_SUBMITTED' });
    expect(prisma.partner.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          kycStatus: 'NOT_SUBMITTED',
          payoutMethodCode: 'ORANGE_MONEY',
          payoutAccountName: 'Sidy Diallo',
          payoutAccountNumber: '+22370112233',
        }),
      }),
    );
    expect(prisma.partnerAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'PARTNER_PAYOUT_UPDATED' }),
      }),
    );
  });

  it('place la commission en statut PENDING pendant 7 jours lorsque commissionHoldDays = 7', async () => {
    const prisma = createMockControlPrisma();
    prisma.partnerProgramSettings.findUnique.mockResolvedValue({
      id: 'DEFAULT',
      commissionRateBps: 2000,
      minWithdrawalXof: 10_000,
      commissionHoldDays: 7,
      processingDelayLabel: '48 à 72 heures ouvrables',
      isRegistrationOpen: true,
    });
    prisma.platformPayment.findUnique.mockResolvedValue({
      id: 'pay-hold',
      merchantId: 'merch-1',
      amountXof: 25_000,
      isRefundedOrCancelled: false,
      merchant: {
        name: 'Boutique Hold 7j',
        users: [{ id: 'owner-1', email: 'client@hold.ml', phone: '+22379000002' }],
        subscription: { planCode: 'PRO', billingCycle: 'MONTHLY' },
      },
    });
    prisma.partnerCommission.findUnique.mockResolvedValue(null);
    prisma.partnerReferral.findUnique.mockResolvedValue({
      id: 'ref-hold',
      status: 'ACTIVE',
      partner: {
        id: 'prt-1',
        userId: 'user-prt-1',
        email: 'partenaire@shopcontrol.ml',
        phone: '+22370000009',
        status: 'ACTIVE',
      },
    });
    prisma.partnerCommission.create.mockImplementation(async ({ data }: any) => ({
      id: 'com-hold',
      ...data,
    }));
    prisma.partnerCommission.findMany.mockResolvedValue([
      { id: 'com-hold', commissionXof: 5_000, status: 'PENDING', paidAt: null },
    ]);

    const service = new PartnersService(
      prisma,
      {} as any,
      { create: jest.fn().mockResolvedValue(undefined) } as any,
    );
    const created = await service.creditCommissionForPayment('pay-hold');

    expect(created).not.toBeNull();
    expect(created!.status).toBe('PENDING');
    expect(created!.commissionXof).toBe(5_000);
    expect(new Date(created!.availableAt).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
  });
});
