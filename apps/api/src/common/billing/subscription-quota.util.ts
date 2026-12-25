import { ForbiddenException } from '@nestjs/common';
import { ControlPrismaService } from '../database/control-prisma.service';

export interface ResolvedSubscriptionQuotas {
  planCode: string;
  maxShops: number;
  maxAgentsPerShop: number;
}

/**
 * Résout les quotas d'abonnement d'un marchand depuis `MerchantSubscription`,
 * ou depuis la formule PRO par défaut dans `PlatformPlanConfig` avant initialisation.
 */
export async function resolveMerchantSubscriptionQuotas(
  controlPrisma: ControlPrismaService,
  merchantId: string,
): Promise<ResolvedSubscriptionQuotas> {
  const sub = await controlPrisma.merchantSubscription?.findUnique({
    where: { merchantId },
    select: { planCode: true, maxShops: true, maxAgentsPerShop: true },
  });
  if (sub) {
    return {
      planCode: sub.planCode,
      maxShops: Math.max(1, sub.maxShops),
      maxAgentsPerShop: Math.max(1, sub.maxAgentsPerShop),
    };
  }

  const defaultPlan = await controlPrisma.platformPlanConfig?.findUnique({
    where: { code: 'PRO' },
    select: { code: true, maxShops: true, maxAgentsPerShop: true },
  });

  return {
    planCode: defaultPlan?.code ?? 'PRO',
    maxShops: Math.max(1, defaultPlan?.maxShops ?? 5),
    maxAgentsPerShop: Math.max(1, defaultPlan?.maxAgentsPerShop ?? 10),
  };
}

/**
 * Vérifie que le marchand n'a pas atteint son quota `maxShops` de boutiques actives.
 */
export async function assertShopQuotaAvailable(
  controlPrisma: ControlPrismaService,
  merchantId: string,
): Promise<void> {
  const [activeShopsCount, quotas] = await Promise.all([
    controlPrisma.shop.count({
      where: { merchantId, status: { not: 'TERMINATED' } },
    }),
    resolveMerchantSubscriptionQuotas(controlPrisma, merchantId),
  ]);

  if (activeShopsCount >= quotas.maxShops) {
    throw new ForbiddenException({
      code: 'SHOP_QUOTA_EXCEEDED',
      message: `Quota de boutiques atteint (${activeShopsCount}/${quotas.maxShops}) pour la formule ${quotas.planCode}. Passez à une formule supérieure pour créer une nouvelle boutique.`,
    });
  }
}

/**
 * Vérifie que la boutique n'a pas atteint son quota `maxAgentsPerShop` d'agents actifs.
 */
export async function assertAgentQuotaAvailable(
  controlPrisma: ControlPrismaService,
  shopId: string,
  merchantId: string,
): Promise<void> {
  const [activeAgentsCount, quotas] = await Promise.all([
    controlPrisma.userShopAccess.count({
      where: {
        shopId,
        isActive: true,
        user: { role: 'AGENT', isActive: true },
      },
    }),
    resolveMerchantSubscriptionQuotas(controlPrisma, merchantId),
  ]);

  if (activeAgentsCount >= quotas.maxAgentsPerShop) {
    throw new ForbiddenException({
      code: 'AGENT_QUOTA_EXCEEDED',
      message: `Quota d’agents atteint pour cette boutique (${activeAgentsCount}/${quotas.maxAgentsPerShop}) pour la formule ${quotas.planCode}. Passez à une formule supérieure pour ajouter un agent.`,
    });
  }
}
