import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { NotificationsService } from './notifications.module';
import { AuthenticatedUser } from '../../common/auth/request-context.types';

const SHOP_1 = '11111111-1111-4111-8111-111111111111';
const SHOP_2 = '22222222-2222-4222-8222-222222222222';
const MERCHANT_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function makeUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    userId: 'user-owner-1',
    email: 'owner@test.com',
    fullName: 'Owner Test',
    role: 'OWNER',
    merchantId: MERCHANT_1,
    merchantStatus: 'ACTIVE',
    sessionId: 'sess-1',
    totpEnabled: false,
    shopAccesses: [],
    ...overrides,
  };
}

describe('NotificationsService — isolation par boutique', () => {
  it('filtre strictement listForUser par shopId pour un OWNER autorisé', async () => {
    const prisma = {
      shop: { findFirst: jest.fn().mockResolvedValue({ id: SHOP_1 }) },
      userShopAccess: { findFirst: jest.fn(), findMany: jest.fn() },
      notification: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    } as any;

    const service = new NotificationsService(prisma);
    await service.listForUser(makeUser(), 1, 12, SHOP_1);

    expect(prisma.shop.findFirst).toHaveBeenCalledWith({
      where: { id: SHOP_1, merchantId: MERCHANT_1 },
      select: { id: true },
    });
    expect(prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { recipientUserId: 'user-owner-1', shopId: SHOP_1 },
      }),
    );
  });

  it('refuse l’accès aux notifications d’une boutique appartenant à un autre marchand', async () => {
    const prisma = {
      shop: { findFirst: jest.fn().mockResolvedValue(null) },
      userShopAccess: { findFirst: jest.fn(), findMany: jest.fn() },
      notification: { findMany: jest.fn(), count: jest.fn(), updateMany: jest.fn() },
    } as any;

    const service = new NotificationsService(prisma);
    await expect(service.listForUser(makeUser(), 1, 12, SHOP_2)).rejects.toThrow(ForbiddenException);
  });

  it('rejette un shopId malformé avec BadRequestException', async () => {
    const prisma = {
      shop: { findFirst: jest.fn() },
      userShopAccess: { findFirst: jest.fn(), findMany: jest.fn() },
      notification: { findMany: jest.fn(), count: jest.fn(), updateMany: jest.fn() },
    } as any;

    const service = new NotificationsService(prisma);
    await expect(service.listForUser(makeUser(), 1, 12, 'not-a-uuid')).rejects.toThrow(BadRequestException);
  });

  it('restreint un AGENT aux boutiques de ses accès actifs et scinde markAllRead par boutique', async () => {
    const prisma = {
      shop: { findFirst: jest.fn().mockResolvedValue({ id: SHOP_1 }) },
      userShopAccess: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([{ shopId: SHOP_1 }]),
      },
      notification: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
    } as any;

    const agent = makeUser({ userId: 'agent-1', role: 'AGENT' });
    const service = new NotificationsService(prisma);

    await service.listForUser(agent, 1, 12);
    expect(prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { recipientUserId: 'agent-1', shopId: { in: [SHOP_1] } },
      }),
    );

    await expect(service.listForUser(agent, 1, 12, SHOP_2)).rejects.toThrow(ForbiddenException);

    await service.markAllRead(makeUser(), SHOP_1);
    expect(prisma.notification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { recipientUserId: 'user-owner-1', isRead: false, shopId: SHOP_1 },
      }),
    );
  });
});
