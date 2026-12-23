import * as crypto from 'crypto';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  BusinessProfileConfig,
  canShopDeliver,
  DEFAULT_CURRENCY,
  DEFAULT_DAILY_REPORT_TIME,
  DEFAULT_DELIVERY_CONFIG,
  DEFAULT_OPENING_HOURS,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_RECEIPT_SETTINGS,
  DEFAULT_TIMEZONE,
  getPaymentMethodsForTimezone,
  normalizeBusinessProfile,
  normalizeShopType,
  normalizeThemeColor,
  SHOP_TYPE_LABELS,
  SHOP_TYPE_SHORT_LABELS,
  ShopType,
  slugifyShopName,
  TaxMode,
  TenantStatus,
} from '@shopcontrol/shared';
import { ControlPrismaService } from '../../common/database/control-prisma.service';
import { ShopDatabaseManagerService } from '../../common/database/shop-database-manager.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.module';
import { AuthenticatedUser } from '../../common/auth/request-context.types';
import { RequestMeta } from '../auth/auth.service';

export interface CreateShopPayload {
  name: string;
  slug?: string;
  shopType?: ShopType;
  businessProfile?: Partial<BusinessProfileConfig>;
  logoUrl?: string | null;
  phone?: string;
  email?: string;
  address?: string;
  currency?: string;
  timezone?: string;
  dailyReportTime?: string;
  taxMode?: TaxMode;
  defaultTaxRateBps?: number;
  requireOperatorPin?: boolean;
  openingHours?: unknown;
  paymentMethods?: unknown;
  deliveryConfig?: unknown;
  receiptSettings?: unknown;
  themeColor?: string | null;
  applyThemeToAllMerchantShops?: boolean;
}

@Injectable()
export class ShopsService {
  private readonly logger = new Logger(ShopsService.name);

  constructor(
    private readonly controlPrisma: ControlPrismaService,
    private readonly shopDbManager: ShopDatabaseManagerService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async ensureUniqueSlug(desired: string): Promise<string> {
    const base = slugifyShopName(desired);
    let candidate = base;
    let attempt = 0;

    while (attempt < 50) {
      const [existingShop, existingRedirect] = await Promise.all([
        this.controlPrisma.shop.findUnique({ where: { slug: candidate }, select: { id: true } }),
        this.controlPrisma.shopSlugRedirect.findUnique({
          where: { oldSlug: candidate },
          select: { id: true },
        }),
      ]);
      if (!existingShop && !existingRedirect) {
        return candidate;
      }
      attempt += 1;
      candidate = `${base}-${attempt + 1}`;
    }

    return `${base}-${crypto.randomBytes(2).toString('hex')}`;
  }

  /**
   * Crée une boutique dans Control DB puis provisionne et migre automatiquement
   * sa propre base de données PostgreSQL dédiée (`shopcontrol_shop_<id>`).
   */
  async createShopForMerchant(
    merchantId: string,
    input: CreateShopPayload,
    actor: { userId: string; role: 'OWNER' | 'SUPER_ADMIN' },
    meta: RequestMeta,
  ) {
    const merchant = await this.controlPrisma.merchant.findUnique({
      where: { id: merchantId },
      select: { id: true, currency: true, defaultTimezone: true },
    });
    if (!merchant) {
      throw new NotFoundException({ code: 'MERCHANT_NOT_FOUND', message: 'Marchand introuvable.' });
    }

    let slug: string;
    if (input.slug) {
      const clean = input.slug.trim().toLowerCase();
      const [dupShop, dupRedirect] = await Promise.all([
        this.controlPrisma.shop.findUnique({ where: { slug: clean }, select: { id: true } }),
        this.controlPrisma.shopSlugRedirect.findUnique({
          where: { oldSlug: clean },
          select: { id: true },
        }),
      ]);
      if (dupShop || dupRedirect) {
        throw new ConflictException({
          code: 'SLUG_ALREADY_USED',
          message: `L’identifiant URL « ${clean} » est déjà utilisé par une autre boutique.`,
        });
      }
      slug = clean;
    } else {
      slug = await this.ensureUniqueSlug(input.name);
    }

    const shopId = crypto.randomUUID();
    const dbName = this.shopDbManager.buildShopDatabaseName(shopId);
    const shopType = normalizeShopType(input.shopType);
    const businessProfile = normalizeBusinessProfile(shopType, input.businessProfile);
    const allowDelivery = canShopDeliver(shopType, businessProfile.enabledShopTypes);
    const currency = input.currency || merchant.currency || DEFAULT_CURRENCY;
    const timezone = input.timezone || merchant.defaultTimezone || DEFAULT_TIMEZONE;
    const dailyReportTime = input.dailyReportTime || DEFAULT_DAILY_REPORT_TIME;
    const openingHours = input.openingHours ?? DEFAULT_OPENING_HOURS;
    const paymentMethods = input.paymentMethods ?? getPaymentMethodsForTimezone(timezone);
    const rawDeliveryCfg = {
      ...DEFAULT_DELIVERY_CONFIG,
      ...((input.deliveryConfig as object) || {}),
    } as Record<string, unknown>;
    const normalizedDeliveryConfig = allowDelivery
      ? rawDeliveryCfg
      : {
          ...rawDeliveryCfg,
          pickupEnabled: true,
          deliveryEnabled: false,
          defaultDeliveryFeeXof: 0,
          deliveryZones: [],
        };

    const shop = await this.controlPrisma.shop.create({
      data: {
        id: shopId,
        merchantId,
        name: input.name,
        slug,
        shopType,
        businessProfile: businessProfile as object,
        status: 'ACTIVE',
        dbName,
        dbStatus: 'PROVISIONING',
        logoUrl: input.logoUrl || null,
        phone: input.phone || null,
        email: input.email || null,
        address: input.address || null,
        currency,
        timezone,
        dailyReportTime,
        taxMode: input.taxMode || 'NONE',
        defaultTaxRateBps: input.defaultTaxRateBps ?? 0,
        requireOperatorPin: input.requireOperatorPin ?? false,
        openingHours: openingHours as object,
        paymentMethods: paymentMethods as object,
        deliveryConfig: normalizedDeliveryConfig as object,
        receiptSettings: { ...DEFAULT_RECEIPT_SETTINGS, ...((input.receiptSettings as object) || {}) } as object,
      },
    });

    try {
      const provisioned = await this.shopDbManager.provisionShopDatabase({
        id: shop.id,
        merchantId: shop.merchantId,
        name: shop.name,
        slug: shop.slug,
        dbName: shop.dbName,
        shopType,
        businessProfile,
        currency: shop.currency,
        timezone: shop.timezone,
        dailyReportTime: shop.dailyReportTime,
        taxMode: shop.taxMode,
        defaultTaxRateBps: shop.defaultTaxRateBps,
        requireOperatorPin: shop.requireOperatorPin,
        paymentMethods: shop.paymentMethods,
        openingHours: shop.openingHours,
      });

      const readyShop = await this.controlPrisma.shop.update({
        where: { id: shop.id },
        data: {
          dbStatus: 'READY',
          dbSchemaVersion: provisioned.schemaVersion,
        },
      });

      await this.auditService.recordControl({
        merchantId,
        shopId: readyShop.id,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'SHOP_CREATED',
        entityType: 'Shop',
        entityId: readyShop.id,
        afterData: {
          name: readyShop.name,
          slug: readyShop.slug,
          dbName: readyShop.dbName,
          dbSchemaVersion: readyShop.dbSchemaVersion,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
      });

      await this.auditService.recordShop({
        shopId: readyShop.id,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'SHOP_DB_PROVISIONED',
        entityType: 'ShopDatabase',
        entityId: readyShop.dbName,
        afterData: {
          dbName: readyShop.dbName,
          schemaVersion: provisioned.schemaVersion,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
      });

      return readyShop;
    } catch (err) {
      this.logger.error(`Échec du provisionnement BDD pour la boutique ${shop.id} (${dbName})`, err);
      await this.controlPrisma.shop.update({
        where: { id: shop.id },
        data: { dbStatus: 'MIGRATION_FAILED' },
      });
      await this.auditService.recordControl({
        merchantId,
        shopId: shop.id,
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'SHOP_DB_MIGRATION_FAILED',
        entityType: 'Shop',
        entityId: shop.id,
        afterData: { dbName, error: err instanceof Error ? err.message : 'unknown' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
      });
      throw err;
    }
  }

  async listShopsForUser(user: AuthenticatedUser) {
    const shopIds = user.shopAccesses.map((s) => s.shopId);
    if (shopIds.length === 0) {
      return [];
    }

    const shops = await this.controlPrisma.shop.findMany({
      where: { id: { in: shopIds } },
      orderBy: { createdAt: 'asc' },
      include: {
        _count: {
          select: {
            userAccesses: { where: { isActive: true } },
            slugRedirects: true,
          },
        },
      },
    });

    return Promise.all(
      shops.map(async (shop) => {
        let operatorsCount = 0;
        let terminalsCount = 0;
        if (shop.dbStatus === 'READY') {
          const client = await this.shopDbManager.getClientForShop(shop.id);
          const [ops, terms] = await Promise.all([
            client.shopOperator.count({ where: { isActive: true } }),
            client.terminal.count({ where: { isActive: true } }),
          ]);
          operatorsCount = ops;
          terminalsCount = terms;
        }

        const shopType = normalizeShopType(shop.shopType);
        return {
          id: shop.id,
          merchantId: shop.merchantId,
          name: shop.name,
          slug: shop.slug,
          shopType,
          businessProfile: normalizeBusinessProfile(shopType, shop.businessProfile),
          status: shop.status,
          statusReason: shop.statusReason,
          dbName: shop.dbName,
          dbStatus: shop.dbStatus,
          dbSchemaVersion: shop.dbSchemaVersion,
          logoUrl: shop.logoUrl,
          themeColor: shop.themeColor ?? null,
          phone: shop.phone,
          email: shop.email,
          address: shop.address,
          currency: shop.currency,
          timezone: shop.timezone,
          dailyReportTime: shop.dailyReportTime,
          taxMode: shop.taxMode,
          defaultTaxRateBps: shop.defaultTaxRateBps,
          requireOperatorPin: shop.requireOperatorPin,
          openingHours: shop.openingHours,
          paymentMethods: shop.paymentMethods,
          deliveryConfig: { ...DEFAULT_DELIVERY_CONFIG, ...((shop.deliveryConfig as object) || {}) },
          receiptSettings: { ...DEFAULT_RECEIPT_SETTINGS, ...((shop.receiptSettings as object) || {}) },
          activeAgentsCount: shop._count.userAccesses,
          activeOperatorsCount: operatorsCount,
          activeTerminalsCount: terminalsCount,
          createdAt: shop.createdAt.toISOString(),
        };
      }),
    );
  }

  async getShopDetails(shopId: string) {
    const shop = await this.controlPrisma.shop.findUnique({
      where: { id: shopId },
      include: {
        slugRedirects: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!shop) {
      throw new NotFoundException({ code: 'SHOP_NOT_FOUND', message: 'Boutique introuvable.' });
    }
    const shopType = normalizeShopType(shop.shopType);
    return {
      ...shop,
      shopType,
      businessProfile: normalizeBusinessProfile(shopType, shop.businessProfile),
      deliveryConfig: { ...DEFAULT_DELIVERY_CONFIG, ...((shop.deliveryConfig as object) || {}) },
      receiptSettings: { ...DEFAULT_RECEIPT_SETTINGS, ...((shop.receiptSettings as object) || {}) },
    };
  }

  async updateShop(
    shopId: string,
    input: Partial<CreateShopPayload>,
    user: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const existing = await this.controlPrisma.shop.findUnique({ where: { id: shopId } });
    if (!existing) {
      throw new NotFoundException({ code: 'SHOP_NOT_FOUND', message: 'Boutique introuvable.' });
    }

    let slugChanged = false;
    let nextSlug = existing.slug;
    if (input.slug && input.slug.trim().toLowerCase() !== existing.slug) {
      const candidate = input.slug.trim().toLowerCase();
      const [dupShop, dupRedirect] = await Promise.all([
        this.controlPrisma.shop.findUnique({ where: { slug: candidate } }),
        this.controlPrisma.shopSlugRedirect.findUnique({ where: { oldSlug: candidate } }),
      ]);
      if (dupShop && dupShop.id !== shopId) {
        throw new ConflictException({
          code: 'SLUG_ALREADY_USED',
          message: `L’identifiant URL « ${candidate} » est déjà utilisé.`,
        });
      }
      if (dupRedirect && dupRedirect.shopId !== shopId) {
        throw new ConflictException({
          code: 'SLUG_ALREADY_USED',
          message: `L’identifiant URL « ${candidate} » est réservé par une redirection existante.`,
        });
      }
      slugChanged = true;
      nextSlug = candidate;
    }

    const nextShopType =
      input.shopType !== undefined
        ? normalizeShopType(input.shopType)
        : normalizeShopType(existing.shopType);
    const shopTypeChanged = input.shopType !== undefined && nextShopType !== normalizeShopType(existing.shopType);

    let nextBusinessProfile: BusinessProfileConfig | undefined;
    if (input.businessProfile !== undefined) {
      const base = shopTypeChanged
        ? normalizeBusinessProfile(nextShopType)
        : normalizeBusinessProfile(nextShopType, existing.businessProfile);
      nextBusinessProfile = normalizeBusinessProfile(nextShopType, {
        ...base,
        ...input.businessProfile,
      });
    } else if (shopTypeChanged) {
      // Changer de secteur applique proprement le preset du nouveau secteur
      nextBusinessProfile = normalizeBusinessProfile(nextShopType);
    }

    const effectiveProfileForDelivery =
      nextBusinessProfile ?? normalizeBusinessProfile(nextShopType, existing.businessProfile);
    const allowDeliveryOnUpdate = canShopDeliver(
      nextShopType,
      effectiveProfileForDelivery.enabledShopTypes,
    );
    const shouldUpdateDeliveryConfig =
      input.deliveryConfig !== undefined || !allowDeliveryOnUpdate;
    const mergedDeliveryConfig = shouldUpdateDeliveryConfig
      ? (() => {
          const base = {
            ...DEFAULT_DELIVERY_CONFIG,
            ...((existing.deliveryConfig as object) || {}),
            ...((input.deliveryConfig as object) || {}),
          } as Record<string, unknown>;
          return allowDeliveryOnUpdate
            ? base
            : {
                ...base,
                pickupEnabled: true,
                deliveryEnabled: false,
                defaultDeliveryFeeXof: 0,
                deliveryZones: [],
              };
        })()
      : undefined;

    const hasThemeUpdate = input.themeColor !== undefined;
    const normalizedThemeColor = hasThemeUpdate ? normalizeThemeColor(input.themeColor) : undefined;

    const updated = await this.controlPrisma.$transaction(async (tx) => {
      if (slugChanged) {
        // Supprime une éventuelle ancienne redirection si la boutique reprend un ancien slug qui lui appartenait
        await tx.shopSlugRedirect.deleteMany({
          where: { oldSlug: nextSlug, shopId },
        });
        // Enregistre l'ancien slug pour garantir que les QR codes déjà imprimés redirigent (Section 8.1)
        await tx.shopSlugRedirect.upsert({
          where: { oldSlug: existing.slug },
          create: { oldSlug: existing.slug, shopId },
          update: { shopId },
        });
      }

      const savedShop = await tx.shop.update({
        where: { id: shopId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(slugChanged ? { slug: nextSlug } : {}),
          ...(input.shopType !== undefined ? { shopType: nextShopType } : {}),
          ...(nextBusinessProfile !== undefined
            ? { businessProfile: nextBusinessProfile as object }
            : {}),
          ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl || null } : {}),
          ...(hasThemeUpdate ? { themeColor: normalizedThemeColor } : {}),
          ...(input.phone !== undefined ? { phone: input.phone || null } : {}),
          ...(input.email !== undefined ? { email: input.email || null } : {}),
          ...(input.address !== undefined ? { address: input.address || null } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          ...(input.dailyReportTime !== undefined ? { dailyReportTime: input.dailyReportTime } : {}),
          ...(input.taxMode !== undefined ? { taxMode: input.taxMode } : {}),
          ...(input.defaultTaxRateBps !== undefined ? { defaultTaxRateBps: input.defaultTaxRateBps } : {}),
          ...(input.requireOperatorPin !== undefined
            ? { requireOperatorPin: input.requireOperatorPin }
            : {}),
          ...(input.openingHours !== undefined ? { openingHours: input.openingHours as object } : {}),
          ...(input.paymentMethods !== undefined
            ? { paymentMethods: input.paymentMethods as object }
            : {}),
          ...(mergedDeliveryConfig !== undefined
            ? { deliveryConfig: mergedDeliveryConfig as object }
            : {}),
          ...(input.receiptSettings !== undefined
            ? {
              receiptSettings: {
                ...DEFAULT_RECEIPT_SETTINGS,
                ...((existing.receiptSettings as object) || {}),
                ...(input.receiptSettings as object),
              } as object,
            }
            : {}),
        },
      });

      if (hasThemeUpdate && input.applyThemeToAllMerchantShops) {
        await tx.shop.updateMany({
          where: { merchantId: existing.merchantId },
          data: { themeColor: normalizedThemeColor },
        });
        await tx.user.updateMany({
          where: { merchantId: existing.merchantId, role: 'OWNER' },
          data: { themeColor: normalizedThemeColor },
        });
      }

      return savedShop;
    });

    const normalizedUpdatedProfile = normalizeBusinessProfile(
      updated.shopType,
      updated.businessProfile,
    );

    if (updated.dbStatus === 'READY') {
      await this.shopDbManager.syncShopLocalConfig({
        id: updated.id,
        merchantId: updated.merchantId,
        name: updated.name,
        slug: updated.slug,
        dbName: updated.dbName,
        shopType: updated.shopType,
        businessProfile: normalizedUpdatedProfile,
        currency: updated.currency,
        timezone: updated.timezone,
        dailyReportTime: updated.dailyReportTime,
        taxMode: updated.taxMode,
        defaultTaxRateBps: updated.defaultTaxRateBps,
        requireOperatorPin: updated.requireOperatorPin,
        paymentMethods: updated.paymentMethods,
        openingHours: updated.openingHours,
      });

      if (shopTypeChanged || input.businessProfile?.enabledShopTypes) {
        await this.shopDbManager
          .seedCategoriesForShopTypes(
            updated.id,
            normalizedUpdatedProfile.enabledShopTypes?.length
              ? normalizedUpdatedProfile.enabledShopTypes
              : [normalizeShopType(updated.shopType)],
          )
          .catch(() => undefined);
      }
    }

    await this.auditService.recordControl({
      merchantId: updated.merchantId,
      shopId: updated.id,
      actorUserId: user.userId,
      actorRole: user.role,
      action: slugChanged ? 'SHOP_SLUG_CHANGED' : 'SHOP_UPDATED',
      entityType: 'Shop',
      entityId: updated.id,
      beforeData: {
        name: existing.name,
        slug: existing.slug,
        requireOperatorPin: existing.requireOperatorPin,
        taxMode: existing.taxMode,
      },
      afterData: {
        name: updated.name,
        slug: updated.slug,
        requireOperatorPin: updated.requireOperatorPin,
        taxMode: updated.taxMode,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    return {
      ...updated,
      shopType: normalizeShopType(updated.shopType),
      businessProfile: normalizedUpdatedProfile,
    };
  }

  /**
   * Demande du Propriétaire au Super Admin pour ajouter un nouveau type de boutique / rayon
   * (ex: une boutique de Cosmétique qui souhaite maintenant vendre des Vêtements).
   */
  async requestShopTypeExpansion(
    shopId: string,
    input: { requestedShopType: ShopType; message?: string },
    user: AuthenticatedUser,
    meta: RequestMeta,
  ) {
    const shop = await this.controlPrisma.shop.findUnique({
      where: { id: shopId },
      include: { merchant: { select: { id: true, name: true } } },
    });
    if (!shop) {
      throw new NotFoundException({ code: 'SHOP_NOT_FOUND', message: 'Boutique introuvable.' });
    }

    const reqType = normalizeShopType(input.requestedShopType);
    const typeLabel = SHOP_TYPE_LABELS[reqType];
    const shortLabel = SHOP_TYPE_SHORT_LABELS[reqType];
    const ticketNum = `TYP-${Date.now().toString(36).toUpperCase().slice(-6)}`;
    const bodyText = `Le propriétaire (${user.fullName}) demande l’activation du type de boutique « ${typeLabel} » (${reqType}) sur la boutique « ${shop.name} » (/s/${shop.slug}).${
      input.message?.trim() ? `\n\nMessage du propriétaire : ${input.message.trim()}` : ''
    }`;

    const ticket = await this.controlPrisma.supportTicket.create({
      data: {
        ticketNumber: ticketNum,
        merchantId: shop.merchantId,
        createdByUserId: user.userId,
        subject: `[Ajout Type Boutique] ${shop.name} → + ${shortLabel}`,
        priority: 'WARNING',
        status: 'OPEN',
        messages: {
          create: {
            senderUserId: user.userId,
            senderRole: user.role,
            senderName: user.fullName,
            body: bodyText,
          },
        },
      },
    });

    // Notifie tous les Super Admins
    const superAdmins = await this.controlPrisma.user.findMany({
      where: { role: 'SUPER_ADMIN', isActive: true },
      select: { id: true },
    });
    for (const sa of superAdmins) {
      await this.notificationsService.create({
        merchantId: shop.merchantId,
        shopId: shop.id,
        recipientUserId: sa.id,
        type: 'PLATFORM',
        priority: 'WARNING',
        title: `Demande d’ajout de type : ${shop.name} (+ ${shortLabel})`,
        message: `${user.fullName} souhaite activer le type « ${shortLabel} » sur la boutique ${shop.name}.`,
        targetPath: '/admin/shops',
      });
    }

    await this.auditService.recordControl({
      merchantId: shop.merchantId,
      shopId: shop.id,
      actorUserId: user.userId,
      actorRole: user.role,
      action: 'SHOP_TYPE_EXPANSION_REQUESTED',
      entityType: 'Shop',
      entityId: shop.id,
      afterData: {
        requestedShopType: reqType,
        ticketNumber: ticket.ticketNumber,
      },
      reason: input.message || null,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    return {
      ok: true,
      ticketNumber: ticket.ticketNumber,
      requestedShopType: reqType,
      message: `Votre demande d’ajout du rayon « ${shortLabel} » a été transmise au Super Admin.`,
    };
  }

  /**
   * Synthèse réelle d'une boutique, lue directement depuis sa base PostgreSQL dédiée.
   */
  async getShopOverview(shopId: string) {
    const shop = await this.controlPrisma.shop.findUnique({
      where: { id: shopId },
      include: {
        _count: {
          select: { userAccesses: { where: { isActive: true } } },
        },
      },
    });
    if (!shop) {
      throw new NotFoundException({ code: 'SHOP_NOT_FOUND', message: 'Boutique introuvable.' });
    }

    let activeOperatorsCount = 0;
    let activeTerminalsCount = 0;
    let shopAuditCount = 0;
    let recentShopEvents: Array<{
      id: string;
      action: string;
      entityType: string;
      declaredOperatorName: string | null;
      createdAt: string;
    }> = [];

    if (shop.dbStatus === 'READY') {
      const client = await this.shopDbManager.getClientForShop(shop.id);
      const [ops, terms, auditCount, latest] = await Promise.all([
        client.shopOperator.count({ where: { isActive: true } }),
        client.terminal.count({ where: { isActive: true } }),
        client.shopAuditLog.count(),
        client.shopAuditLog.findMany({
          orderBy: { createdAt: 'desc' },
          take: 8,
          select: {
            id: true,
            action: true,
            entityType: true,
            declaredOperatorName: true,
            createdAt: true,
          },
        }),
      ]);
      activeOperatorsCount = ops;
      activeTerminalsCount = terms;
      shopAuditCount = auditCount;
      recentShopEvents = latest.map((e) => ({
        ...e,
        createdAt: e.createdAt.toISOString(),
      }));
    }

    return {
      shop: {
        id: shop.id,
        name: shop.name,
        slug: shop.slug,
        status: shop.status,
        dbName: shop.dbName,
        dbStatus: shop.dbStatus,
        dbSchemaVersion: shop.dbSchemaVersion,
        currency: shop.currency,
        timezone: shop.timezone,
        dailyReportTime: shop.dailyReportTime,
        requireOperatorPin: shop.requireOperatorPin,
      },
      metrics: {
        activeAgentsCount: shop._count.userAccesses,
        activeOperatorsCount,
        activeTerminalsCount,
        shopAuditCount,
      },
      recentShopEvents,
    };
  }

  /**
   * Route publique (préparation Lot 5 + Critère #29) :
   * Résout un slug ou une redirection d'ancien slug, et reflète exactement la cascade de statuts.
   */
  async getPublicShopStatus(slug: string) {
    const clean = slug.trim().toLowerCase();

    let shop = await this.controlPrisma.shop.findUnique({
      where: { slug: clean },
      include: {
        merchant: { select: { name: true, status: true } },
      },
    });

    if (!shop) {
      const redirect = await this.controlPrisma.shopSlugRedirect.findUnique({
        where: { oldSlug: clean },
        include: {
          shop: {
            include: { merchant: { select: { name: true, status: true } } },
          },
        },
      });
      if (!redirect) {
        throw new NotFoundException({
          code: 'SHOP_NOT_FOUND',
          message: 'Cette boutique est introuvable.',
        });
      }
      return {
        redirectToSlug: redirect.shop.slug,
        available: false,
        status: redirect.shop.status,
      };
    }

    const effectiveStatus = this.resolveEffectivePublicStatus(
      shop.merchant.status as TenantStatus,
      shop.status as TenantStatus,
    );

    if (effectiveStatus === 'SUSPENDED') {
      return {
        redirectToSlug: null,
        available: false,
        status: 'SUSPENDED' as const,
        shopName: shop.name,
        message: 'Boutique momentanément indisponible. Aucune commande ne peut être passée pour le moment.',
      };
    }

    if (effectiveStatus === 'TERMINATED') {
      return {
        redirectToSlug: null,
        available: false,
        status: 'TERMINATED' as const,
        shopName: shop.name,
        message: 'Cette vitrine n’est plus en ligne.',
      };
    }

    return {
      redirectToSlug: null,
      available: true,
      status: effectiveStatus,
      shop: {
        id: shop.id,
        name: shop.name,
        slug: shop.slug,
        shopType: normalizeShopType(shop.shopType),
        businessProfile: normalizeBusinessProfile(shop.shopType, shop.businessProfile),
        logoUrl: shop.logoUrl,
        phone: shop.phone,
        email: shop.email,
        address: shop.address,
        currency: shop.currency,
        timezone: shop.timezone,
        openingHours: shop.openingHours,
        deliveryConfig: { ...DEFAULT_DELIVERY_CONFIG, ...((shop.deliveryConfig as object) || {}) },
        receiptSettings: { ...DEFAULT_RECEIPT_SETTINGS, ...((shop.receiptSettings as object) || {}) },
      },
    };
  }

  private resolveEffectivePublicStatus(
    merchantStatus: TenantStatus,
    shopStatus: TenantStatus,
  ): TenantStatus {
    if (merchantStatus === 'TERMINATED' || shopStatus === 'TERMINATED') return 'TERMINATED';
    if (merchantStatus === 'SUSPENDED' || shopStatus === 'SUSPENDED') return 'SUSPENDED';
    if (merchantStatus === 'PAST_DUE' || shopStatus === 'PAST_DUE') return 'PAST_DUE';
    return 'ACTIVE';
  }
}
