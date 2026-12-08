import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  bulkUpdateProductCostsSchema,
  calculateProductPromotion,
  CategorySellingMode,
  createCategorySchema,
  createProductSchema,
  generateProductBarcodeEan13,
  generateProductSku,
  getSuggestedCategoriesForShopTypes,
  normalizeBusinessProfile,
  normalizeCategorySellingMode,
  normalizeShopType,
  updateCategorySchema,
  updateProductSchema,
  ventilateProductStockSchema,
} from '@shopcontrol/shared';
import {
  CurrentOperator,
  CurrentUser,
  RequirePermissions,
  Roles,
} from '../../common/auth/auth.decorators';
import {
  AuthenticatedUser,
  DeclaredOperatorContext,
  RequestWithAuth,
} from '../../common/auth/request-context.types';
import { ControlPrismaService } from '../../common/database/control-prisma.service';
import { ShopDatabaseManagerService } from '../../common/database/shop-database-manager.service';
import { OperatorGuard } from '../../common/guards/operator.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { ShopScopeGuard } from '../../common/guards/shop-scope.guard';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AuditService } from '../audit/audit.service';
import { InventoryService } from '../inventory/inventory.module';
import { RequestMeta } from '../auth/auth.service';

/**
 * Calcule le coût unitaire XOF à appliquer sur une ligne de vente historique restée sans coût,
 * en respectant le conditionnement (carton/sac) ou la vente au poids / montant (milli-unités).
 */
export function computeMissingLineUnitCostXof(
  baseUnitCostXof: number,
  line: { bulkMultiplier?: number | null; fractionalQtyMilli?: number | null },
): number {
  const safeBase = Math.max(0, Math.round(baseUnitCostXof));
  if (line.fractionalQtyMilli != null && line.fractionalQtyMilli > 0) {
    return Math.round((safeBase * line.fractionalQtyMilli) / 1000);
  }
  const mult = Math.max(1, Math.round(line.bulkMultiplier || 1));
  return safeBase * mult;
}

/**
 * Filtre strictement le coût d'achat lorsqu'un acteur n'a pas `finance:read_margins`.
 */
export function sanitizeProductCostForActor(
  canWriteCost: boolean,
  requestedCost: number | null | undefined,
): number | null | undefined {
  if (!canWriteCost) return undefined;
  return requestedCost;
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly controlPrisma: ControlPrismaService,
    private readonly shopDbManager: ShopDatabaseManagerService,
    private readonly inventoryService: InventoryService,
    private readonly auditService: AuditService,
  ) { }

  private canReadCosts(user: AuthenticatedUser, shopId: string): boolean {
    if (user.role === 'OWNER' || user.role === 'SUPER_ADMIN') return true;
    const access = user.shopAccesses.find((s) => s.shopId === shopId);
    return Boolean(access?.permissions['finance:read_margins']);
  }

  /**
   * Synchronise rétroactivement les lignes de ventes et mouvements de stock restés à `unitCostXof = null`
   * sans jamais écraser les coûts historiques déjà renseignés.
   */
  private async syncMissingCostsInTx(
    tx: any,
    productId: string,
    newCostXof: number,
  ): Promise<{ syncedSaleLinesCount: number; syncedMovementsCount: number }> {
    const safeCost = Math.max(0, Math.round(newCostXof));
    const variantsWithOwnCost = await tx.productVariant.findMany({
      where: { productId, costPriceXof: { not: null } },
      select: { id: true },
    });
    const excludedVariantIds = variantsWithOwnCost.map((v: { id: string }) => v.id);

    const missingLines = await tx.saleLine.findMany({
      where: {
        productId,
        unitCostXof: null,
        ...(excludedVariantIds.length > 0
          ? { OR: [{ variantId: null }, { variantId: { notIn: excludedVariantIds } }] }
          : {}),
      },
      select: {
        id: true,
        bulkMultiplier: true,
        fractionalQtyMilli: true,
      },
    });

    const groupedIds = new Map<number, string[]>();
    for (const line of missingLines) {
      const computedCost = computeMissingLineUnitCostXof(safeCost, line);
      const list = groupedIds.get(computedCost) ?? [];
      list.push(line.id);
      groupedIds.set(computedCost, list);
    }

    let syncedSaleLinesCount = 0;
    for (const [unitCostXof, ids] of groupedIds.entries()) {
      const res = await tx.saleLine.updateMany({
        where: { id: { in: ids }, unitCostXof: null },
        data: { unitCostXof },
      });
      syncedSaleLinesCount += res.count || 0;
    }

    const movRes = await tx.stockMovement.updateMany({
      where: {
        productId,
        unitCostXof: null,
        ...(excludedVariantIds.length > 0
          ? { OR: [{ variantId: null }, { variantId: { notIn: excludedVariantIds } }] }
          : {}),
      },
      data: { unitCostXof: safeCost },
    });

    return {
      syncedSaleLinesCount,
      syncedMovementsCount: movRes.count || 0,
    };
  }

  async listCategories(shopId: string) {
    const [shop, client] = await Promise.all([
      this.controlPrisma.shop.findUnique({
        where: { id: shopId },
        select: { shopType: true },
      }),
      this.shopDbManager.getClientForShop(shopId),
    ]);
    const shopType = normalizeShopType(shop?.shopType);
    const categories = await client.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: true } } },
    });
    return categories.map((c) => ({
      id: c.id,
      name: c.name,
      sellingMode: normalizeCategorySellingMode(c.sellingMode, shopType, c.name),
      description: c.description,
      sortOrder: c.sortOrder,
      isActive: c.isActive,
      productsCount: c._count.products,
    }));
  }

  async createCategory(
    shopId: string,
    input: {
      name: string;
      sellingMode?: CategorySellingMode;
      description?: string;
      sortOrder?: number;
    },
  ) {
    const [shop, client] = await Promise.all([
      this.controlPrisma.shop.findUnique({
        where: { id: shopId },
        select: { shopType: true },
      }),
      this.shopDbManager.getClientForShop(shopId),
    ]);
    const existing = await client.category.findUnique({ where: { name: input.name } });
    if (existing) {
      throw new ConflictException({
        code: 'CATEGORY_EXISTS',
        message: `La catégorie « ${input.name} » existe déjà.`,
      });
    }
    const sellingMode = normalizeCategorySellingMode(
      input.sellingMode,
      normalizeShopType(shop?.shopType),
      input.name,
    );
    return client.category.create({
      data: {
        name: input.name,
        sellingMode,
        description: input.description || null,
        sortOrder: input.sortOrder ?? 0,
      },
    });
  }

  async updateCategory(
    shopId: string,
    categoryId: string,
    input: {
      name?: string;
      sellingMode?: CategorySellingMode;
      description?: string;
      sortOrder?: number;
      isActive?: boolean;
    },
  ) {
    const client = await this.shopDbManager.getClientForShop(shopId);
    const existing = await client.category.findUnique({ where: { id: categoryId } });
    if (!existing) {
      throw new NotFoundException({ code: 'CATEGORY_NOT_FOUND', message: 'Catégorie introuvable.' });
    }
    return client.category.update({
      where: { id: categoryId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.sellingMode !== undefined ? { sellingMode: input.sellingMode } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
  }

  async seedSuggestedCategories(shopId: string) {
    const shop = await this.controlPrisma.shop.findUnique({
      where: { id: shopId },
      select: { shopType: true, businessProfile: true },
    });
    const shopType = normalizeShopType(shop?.shopType);
    const profile = normalizeBusinessProfile(shopType, shop?.businessProfile);
    const suggested = getSuggestedCategoriesForShopTypes(
      profile.enabledShopTypes?.length ? profile.enabledShopTypes : [shopType],
    );
    const client = await this.shopDbManager.getClientForShop(shopId);

    let createdCount = 0;
    for (let i = 0; i < suggested.length; i += 1) {
      const tpl = suggested[i];
      const existing = await client.category.findUnique({ where: { name: tpl.name } });
      if (!existing) {
        await client.category.create({
          data: {
            name: tpl.name,
            sellingMode: tpl.sellingMode,
            description: tpl.description,
            sortOrder: i,
            isActive: true,
          },
        });
        createdCount += 1;
      } else if (existing.sellingMode === 'STANDARD_PIECE' && tpl.sellingMode !== 'STANDARD_PIECE') {
        await client.category.update({
          where: { id: existing.id },
          data: { sellingMode: tpl.sellingMode, description: existing.description || tpl.description },
        });
      }
    }

    const categories = await this.listCategories(shopId);
    return { shopType, createdCount, categories };
  }

  async listProducts(
    shopId: string,
    user: AuthenticatedUser,
    params: {
      search?: string;
      categoryId?: string;
      status?: string;
      page?: number;
      limit?: number;
      cursor?: string;
    },
  ) {
    const client = await this.shopDbManager.getClientForShop(shopId);
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(200, Math.max(1, params.limit || 50));
    const showCost = this.canReadCosts(user, shopId);

    const where: Record<string, unknown> = {};
    if (params.categoryId) where.categoryId = params.categoryId;
    if (params.status) {
      if (params.status !== 'ALL') {
        where.status = params.status;
      }
    } else {
      where.status = { not: 'ARCHIVED' };
    }
    if (params.search?.trim()) {
      const q = params.search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { sku: { contains: q, mode: 'insensitive' } },
        { barcode: { contains: q, mode: 'insensitive' } },
        { brand: { contains: q, mode: 'insensitive' } },
        { modelName: { contains: q, mode: 'insensitive' } },
      ];
    }

    const now = new Date();
    const [total, products, activePromos] = await Promise.all([
      client.product.count({ where }),
      client.product.findMany({
        where,
        orderBy: [{ isPinnedPos: 'desc' }, { id: 'asc' }],
        take: limit,
        ...(params.cursor
          ? { skip: 1, cursor: { id: params.cursor } }
          : { skip: (page - 1) * limit }),
        include: {
          category: { select: { id: true, name: true } },
          variants: { where: { isActive: true }, orderBy: { name: 'asc' } },
          stockBalances: true,
          batches: {
            where: { status: 'ACTIVE', remainingQty: { gt: 0 } },
            orderBy: { expiryDate: 'asc' },
          },
        },
      }),
      client.promotion.findMany({
        where: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } },
        orderBy: { discountPercent: 'desc' },
      }),
    ]);

    return {
      items: products.map((p) => {
        const promoInfo = calculateProductPromotion(p.salePriceXof, p.id, activePromos, now);
        const baseBal = p.stockBalances.find((b) => b.variantKey === 'BASE');
        let totalVariantPhys = 0;
        let totalVariantRes = 0;
        for (const v of p.variants) {
          const vBal = p.stockBalances.find((b) => b.variantKey === v.id);
          totalVariantPhys += vBal?.physicalQty ?? 0;
          totalVariantRes += vBal?.reservedQty ?? 0;
        }

        const basePhys = baseBal?.physicalQty ?? 0;
        const baseRes = baseBal?.reservedQty ?? 0;
        const stockPhysical = basePhys + totalVariantPhys;
        const stockRemainderMilli = baseBal?.fractionalRemainderMilli ?? 0;
        const stockReserved = baseRes + totalVariantRes;
        const stockPhysicalDecimal = Number(
          ((stockPhysical * 1000 + stockRemainderMilli) / 1000).toFixed(3),
        );
        const stockAvailableDecimal = Number(
          (((stockPhysical - stockReserved) * 1000 + stockRemainderMilli) / 1000).toFixed(3),
        );
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          barcode: p.barcode,
          description: p.description,
          categoryId: p.categoryId,
          categoryName: p.category?.name ?? null,
          unit: p.unit,
          salePriceXof: p.salePriceXof,
          promoPriceXof: promoInfo.promoPriceXof,
          discountPercent: promoInfo.discountPercent,
          savingsXof: promoInfo.savingsXof,
          promoEndsAt: promoInfo.promoEndsAt,
          promoName: promoInfo.promoName,
          costPriceXof: showCost ? p.costPriceXof : null,
          hasCostPrice: p.costPriceXof !== null,
          alertThreshold: p.alertThreshold,
          status: p.status,
          imageUrls: Array.isArray(p.imageUrls) ? p.imageUrls : [],
          availableSizes: Array.isArray(p.availableSizes) ? p.availableSizes : [],
          availableColors: Array.isArray(p.availableColors) ? p.availableColors : [],
          brand: p.brand,
          modelName: p.modelName,
          volumeLabel: p.volumeLabel,
          isPinnedPos: p.isPinnedPos,
          wholesalePriceXof: p.wholesalePriceXof,
          wholesaleMinQty: p.wholesaleMinQty,
          bulkUnitLabel: p.bulkUnitLabel,
          unitsPerBulk: p.unitsPerBulk,
          bulkSalePriceXof: p.bulkSalePriceXof,
          allowFractionalSale: p.allowFractionalSale,
          expiryDate: p.expiryDate ? p.expiryDate.toISOString() : null,
          warrantyMonths: p.warrantyMonths,
          trackSerialNumber: p.trackSerialNumber,
          stockPhysical,
          stockRemainderMilli,
          stockPhysicalDecimal,
          stockReserved,
          stockAvailable: stockPhysical - stockReserved,
          stockAvailableDecimal,
          activeBatches: p.batches.map((b) => ({
            id: b.id,
            batchNumber: b.batchNumber,
            expiryDate: b.expiryDate.toISOString(),
            initialQty: b.initialQty,
            remainingQty: b.remainingQty,
          })),
          variants: p.variants.map((v) => {
            const vBal = p.stockBalances.find((b) => b.variantKey === v.id);
            const vPhys = vBal?.physicalQty ?? 0;
            const vRes = vBal?.reservedQty ?? 0;
            const vBasePrice = v.salePriceXof ?? p.salePriceXof;
            const vPromoInfo = calculateProductPromotion(vBasePrice, p.id, activePromos, now);
            return {
              id: v.id,
              name: v.name,
              sku: v.sku,
              barcode: v.barcode,
              salePriceXof: vBasePrice,
              promoPriceXof: vPromoInfo.promoPriceXof,
              discountPercent: vPromoInfo.discountPercent,
              savingsXof: vPromoInfo.savingsXof,
              promoEndsAt: vPromoInfo.promoEndsAt,
              costPriceXof: showCost ? (v.costPriceXof ?? p.costPriceXof) : null,
              alertThreshold: v.alertThreshold,
              stockPhysical: vPhys,
              stockReserved: vRes,
              stockAvailable: vPhys - vRes,
            };
          }),
          createdAt: p.createdAt.toISOString(),
        };
      }),
      total,
      page,
      limit,
      nextCursor: products.length === limit ? products[products.length - 1].id : null,
    };
  }

  async createProduct(
    shopId: string,
    input: any,
    user: AuthenticatedUser,
    operator: DeclaredOperatorContext | undefined,
    meta: RequestMeta,
  ) {
    const [shop, client] = await Promise.all([
      this.controlPrisma.shop.findUnique({
        where: { id: shopId },
        select: { name: true },
      }),
      this.shopDbManager.getClientForShop(shopId),
    ]);

    const category = input.categoryId
      ? await client.category.findUnique({
        where: { id: input.categoryId },
        select: { name: true },
      })
      : null;

    let finalSku = typeof input.sku === 'string' ? input.sku.trim() : '';
    if (finalSku) {
      const dup = await client.product.findUnique({ where: { sku: finalSku } });
      if (dup) {
        throw new ConflictException({
          code: 'SKU_ALREADY_USED',
          message: `La référence SKU « ${finalSku} » existe déjà dans cette boutique.`,
        });
      }
    } else {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const candidate = generateProductSku({
          shopName: shop?.name,
          categoryName: category?.name,
          productName: input.name,
          uniqueSeed: 1000 + Math.floor(Math.random() * 9000),
        });
        const dup = await client.product.findUnique({ where: { sku: candidate } });
        if (!dup) {
          finalSku = candidate;
          break;
        }
      }
      if (!finalSku) {
        finalSku = generateProductSku({
          shopName: shop?.name,
          categoryName: category?.name,
          productName: input.name,
          uniqueSeed: `${Date.now().toString().slice(-4)}`,
        });
      }
    }

    let finalBarcode = typeof input.barcode === 'string' ? input.barcode.trim() : '';
    if (!finalBarcode) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const candidate = generateProductBarcodeEan13({
          shopName: shop?.name,
          categoryName: category?.name,
          productName: input.name,
          uniqueSeed: `${Date.now()}-${attempt}-${Math.floor(Math.random() * 100000)}`,
        });
        const dup = await client.product.findFirst({ where: { barcode: candidate } });
        if (!dup) {
          finalBarcode = candidate;
          break;
        }
      }
    }

    const canWriteCost = this.canReadCosts(user, shopId);
    // Préparation des variantes avec SKU et code-barres EAN-13 automatiques si non fournis
    const preparedVariants = (input.variants || []).map((v: any, idx: number) => {
      const vName = (v.name || '').trim();
      const vSku =
        v.sku?.trim() ||
        `${finalSku}-${vName.slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, 'X') || 'VAR'}-${idx + 1}`;
      const vBarcode =
        v.barcode?.trim() ||
        generateProductBarcodeEan13({
          shopName: shop?.name,
          categoryName: category?.name,
          productName: `${input.name} ${vName}`,
          uniqueSeed: `${Date.now()}-${idx + 1}`,
        });
      const safeVarCost = sanitizeProductCostForActor(canWriteCost, v.costPriceXof);
      return {
        name: vName,
        sku: vSku,
        barcode: vBarcode,
        salePriceXof: v.salePriceXof ?? null,
        costPriceXof: safeVarCost ?? null,
        alertThreshold: v.alertThreshold ?? 5,
        isActive: v.isActive ?? true,
        initialStockQty: v.initialStockQty && v.initialStockQty > 0 ? v.initialStockQty : 0,
      };
    });

    const safeProductCost = sanitizeProductCostForActor(canWriteCost, input.costPriceXof);
    const created = await client.$transaction(async (tx) => {
      const parsedExpiry = input.expiryDate ? new Date(input.expiryDate) : null;
      const product = await tx.product.create({
        data: {
          name: input.name,
          sku: finalSku,
          barcode: finalBarcode || null,
          description: input.description || null,
          categoryId: input.categoryId ?? null,
          unit: input.unit || 'unité',
          salePriceXof: input.salePriceXof,
          costPriceXof: safeProductCost ?? null,
          alertThreshold: input.alertThreshold ?? 5,
          status: input.status || 'DRAFT',
          imageUrls: input.imageUrls || [],
          availableSizes: input.availableSizes || [],
          availableColors: input.availableColors || [],
          brand: input.brand?.trim() || null,
          modelName: input.modelName?.trim() || null,
          volumeLabel: input.volumeLabel?.trim() || null,
          isPinnedPos: Boolean(input.isPinnedPos),
          wholesalePriceXof: input.wholesalePriceXof ?? null,
          wholesaleMinQty: input.wholesaleMinQty ?? null,
          bulkUnitLabel: input.bulkUnitLabel?.trim() || null,
          unitsPerBulk: input.unitsPerBulk ?? null,
          bulkSalePriceXof: input.bulkSalePriceXof ?? null,
          allowFractionalSale: Boolean(input.allowFractionalSale),
          expiryDate: parsedExpiry,
          warrantyMonths: input.warrantyMonths ?? null,
          trackSerialNumber: Boolean(input.trackSerialNumber),
          ...(preparedVariants.length
            ? {
              variants: {
                create: preparedVariants.map((v: any) => ({
                  name: v.name,
                  sku: v.sku,
                  barcode: v.barcode,
                  salePriceXof: v.salePriceXof,
                  costPriceXof: v.costPriceXof,
                  alertThreshold: v.alertThreshold,
                  isActive: v.isActive,
                })),
              },
            }
            : {}),
        },
        include: { variants: true },
      });

      // Stock initial par variante ou global
      if (product.variants?.length) {
        for (let idx = 0; idx < product.variants.length; idx += 1) {
          const createdVar = product.variants[idx];
          const prep = preparedVariants[idx];
          if (prep?.initialStockQty && prep.initialStockQty > 0) {
            await this.inventoryService.applyMovementInTx(tx, {
              productId: product.id,
              variantId: createdVar.id,
              movementType: 'INITIAL_IMPORT',
              quantityDelta: prep.initialStockQty,
              unitCostXof: createdVar.costPriceXof ?? product.costPriceXof,
              referenceType: 'PRODUCT_CREATE_VARIANT',
              referenceId: createdVar.id,
              reason: `Stock initial variante « ${createdVar.name} »`,
              actorUserId: user.userId,
              declaredOperatorId: operator?.id ?? null,
              declaredOperatorName: operator?.firstName ?? null,
            });
          }
        }
      } else if (input.initialStockQty && input.initialStockQty > 0) {
        await this.inventoryService.applyMovementInTx(tx, {
          productId: product.id,
          movementType: 'INITIAL_IMPORT',
          quantityDelta: input.initialStockQty,
          unitCostXof: product.costPriceXof,
          referenceType: 'PRODUCT_CREATE',
          referenceId: product.id,
          reason: 'Stock initial à la création du produit',
          actorUserId: user.userId,
          declaredOperatorId: operator?.id ?? null,
          declaredOperatorName: operator?.firstName ?? null,
        });

        if (parsedExpiry) {
          await tx.productBatch.create({
            data: {
              productId: product.id,
              batchNumber: input.batchNumber?.trim() || 'LOT-INIT',
              expiryDate: parsedExpiry,
              initialQty: input.initialStockQty,
              remainingQty: input.initialStockQty,
              status: 'ACTIVE',
              notes: 'Lot initial créé à l’ajout du produit',
            },
          });
        }
      }

      return product;
    });

    await this.auditService.recordShop({
      shopId,
      actorUserId: user.userId,
      actorRole: user.role,
      declaredOperatorId: operator?.id ?? null,
      declaredOperatorName: operator?.firstName ?? null,
      action: 'PRODUCT_CREATED',
      entityType: 'Product',
      entityId: created.id,
      afterData: {
        name: created.name,
        sku: created.sku,
        salePriceXof: created.salePriceXof,
        status: created.status,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    return created;
  }

  async updateProduct(
    shopId: string,
    productId: string,
    input: any,
    user: AuthenticatedUser,
    operator: DeclaredOperatorContext | undefined,
    meta: RequestMeta,
  ) {
    const client = await this.shopDbManager.getClientForShop(shopId);
    const existing = await client.product.findUnique({ where: { id: productId } });
    if (!existing) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Produit introuvable.' });
    }

    if (input.sku && input.sku !== existing.sku) {
      const dup = await client.product.findUnique({ where: { sku: input.sku } });
      if (dup) {
        throw new ConflictException({
          code: 'SKU_ALREADY_USED',
          message: `La référence SKU « ${input.sku} » est déjà utilisée.`,
        });
      }
    }

    const canWriteCost = this.canReadCosts(user, shopId);
    const safeUpdateCost = sanitizeProductCostForActor(canWriteCost, input.costPriceXof);

    const updated = await client.$transaction(async (tx) => {
      const prod = await tx.product.update({
        where: { id: productId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.sku !== undefined ? { sku: input.sku } : {}),
          ...(input.barcode !== undefined ? { barcode: input.barcode || null } : {}),
          ...(input.description !== undefined ? { description: input.description || null } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.unit !== undefined ? { unit: input.unit } : {}),
          ...(input.salePriceXof !== undefined ? { salePriceXof: input.salePriceXof } : {}),
          ...(safeUpdateCost !== undefined ? { costPriceXof: safeUpdateCost } : {}),
          ...(input.alertThreshold !== undefined ? { alertThreshold: input.alertThreshold } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.imageUrls !== undefined ? { imageUrls: input.imageUrls } : {}),
          ...(input.availableSizes !== undefined ? { availableSizes: input.availableSizes } : {}),
          ...(input.availableColors !== undefined ? { availableColors: input.availableColors } : {}),
          ...(input.brand !== undefined ? { brand: input.brand?.trim() || null } : {}),
          ...(input.modelName !== undefined ? { modelName: input.modelName?.trim() || null } : {}),
          ...(input.volumeLabel !== undefined ? { volumeLabel: input.volumeLabel?.trim() || null } : {}),
          ...(input.isPinnedPos !== undefined ? { isPinnedPos: Boolean(input.isPinnedPos) } : {}),
          ...(input.wholesalePriceXof !== undefined
            ? { wholesalePriceXof: input.wholesalePriceXof }
            : {}),
          ...(input.wholesaleMinQty !== undefined
            ? { wholesaleMinQty: input.wholesaleMinQty }
            : {}),
          ...(input.bulkUnitLabel !== undefined ? { bulkUnitLabel: input.bulkUnitLabel?.trim() || null } : {}),
          ...(input.unitsPerBulk !== undefined ? { unitsPerBulk: input.unitsPerBulk } : {}),
          ...(input.bulkSalePriceXof !== undefined ? { bulkSalePriceXof: input.bulkSalePriceXof } : {}),
          ...(input.allowFractionalSale !== undefined
            ? { allowFractionalSale: Boolean(input.allowFractionalSale) }
            : {}),
          ...(input.expiryDate !== undefined
            ? { expiryDate: input.expiryDate ? new Date(input.expiryDate) : null }
            : {}),
          ...(input.warrantyMonths !== undefined ? { warrantyMonths: input.warrantyMonths } : {}),
          ...(input.trackSerialNumber !== undefined
            ? { trackSerialNumber: Boolean(input.trackSerialNumber) }
            : {}),
        },
      });

      if (Array.isArray(input.variants)) {
        const dbVariants = await tx.productVariant.findMany({ where: { productId } });
        const keptIds: string[] = [];

        for (let idx = 0; idx < input.variants.length; idx += 1) {
          const v = input.variants[idx];
          const vName = (v.name || '').trim();
          if (!vName) continue;

          if (v.id && dbVariants.some((dbV) => dbV.id === v.id)) {
            keptIds.push(v.id);
            await tx.productVariant.update({
              where: { id: v.id },
              data: {
                name: vName,
                sku: v.sku?.trim() || null,
                barcode: v.barcode?.trim() || null,
                salePriceXof: v.salePriceXof ?? null,
                ...(canWriteCost ? { costPriceXof: v.costPriceXof ?? null } : {}),
                alertThreshold: v.alertThreshold ?? 5,
                isActive: v.isActive ?? true,
              },
            });

            if (v.targetStockQty !== undefined && v.targetStockQty !== null) {
              const vBal = await tx.stockBalance.findUnique({
                where: {
                  productId_variantKey: {
                    productId,
                    variantKey: v.id,
                  },
                },
              });
              const currentQty = vBal?.physicalQty ?? 0;
              const targetQty = Number(v.targetStockQty);
              const diff = targetQty - currentQty;
              if (diff !== 0) {
                await this.inventoryService.applyMovementInTx(tx, {
                  productId,
                  variantId: v.id,
                  movementType: 'INVENTORY_ADJUSTMENT',
                  quantityDelta: diff,
                  unitCostXof: v.costPriceXof ?? prod.costPriceXof,
                  referenceType: 'MANUAL_VARIANT_ADJUST',
                  referenceId: v.id,
                  reason: `Mise à jour stock variante « ${vName} » (${currentQty} -> ${targetQty})`,
                  actorUserId: user.userId,
                  declaredOperatorId: operator?.id ?? null,
                  declaredOperatorName: operator?.firstName ?? null,
                });
              }
            }
          } else {
            const vSku =
              v.sku?.trim() ||
              `${prod.sku}-${vName.slice(0, 3).toUpperCase().replace(/[^A-Z0-9]/g, 'X') || 'VAR'}-${idx + 1}`;
            const vBarcode =
              v.barcode?.trim() ||
              generateProductBarcodeEan13({
                shopName: null,
                categoryName: null,
                productName: `${prod.name} ${vName}`,
                uniqueSeed: `${Date.now()}-${idx + 1}`,
              });
            const createdVar = await tx.productVariant.create({
              data: {
                productId,
                name: vName,
                sku: vSku,
                barcode: vBarcode,
                salePriceXof: v.salePriceXof ?? null,
                costPriceXof: sanitizeProductCostForActor(canWriteCost, v.costPriceXof) ?? null,
                alertThreshold: v.alertThreshold ?? 5,
                isActive: v.isActive ?? true,
              },
            });
            keptIds.push(createdVar.id);

            const initialQty = v.targetStockQty ?? v.initialStockQty ?? 0;
            if (initialQty > 0) {
              await this.inventoryService.applyMovementInTx(tx, {
                productId,
                variantId: createdVar.id,
                movementType: 'INITIAL_IMPORT',
                quantityDelta: initialQty,
                unitCostXof: createdVar.costPriceXof ?? prod.costPriceXof,
                referenceType: 'PRODUCT_ADD_VARIANT',
                referenceId: createdVar.id,
                reason: `Stock initial nouvelle variante « ${createdVar.name} »`,
                actorUserId: user.userId,
                declaredOperatorId: operator?.id ?? null,
                declaredOperatorName: operator?.firstName ?? null,
              });
            }
          }
        }

        // Désactive en douceur les variantes supprimées de l'interface
        if (dbVariants.length > 0) {
          const removedIds = dbVariants.filter((dbV) => !keptIds.includes(dbV.id)).map((dbV) => dbV.id);
          if (removedIds.length > 0) {
            await tx.productVariant.updateMany({
              where: { id: { in: removedIds } },
              data: { isActive: false },
            });
          }
        }
      }

      // Synchronise les ventes historiques restées sans coût dès que le propriétaire renseigne un coût
      if (canWriteCost && prod.costPriceXof !== null) {
        await this.syncMissingCostsInTx(tx, prod.id, prod.costPriceXof);
      }

      return prod;
    });

    await this.auditService.recordShop({
      shopId,
      actorUserId: user.userId,
      actorRole: user.role,
      declaredOperatorId: operator?.id ?? null,
      declaredOperatorName: operator?.firstName ?? null,
      action: 'PRODUCT_UPDATED',
      entityType: 'Product',
      entityId: productId,
      beforeData: {
        name: existing.name,
        salePriceXof: existing.salePriceXof,
        status: existing.status,
      },
      afterData: {
        name: updated.name,
        salePriceXof: updated.salePriceXof,
        status: updated.status,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    return canWriteCost ? updated : { ...updated, costPriceXof: null };
  }

  async deleteProduct(
    shopId: string,
    productId: string,
    user: AuthenticatedUser,
    operator: DeclaredOperatorContext | undefined,
    meta: RequestMeta,
  ) {
    const client = await this.shopDbManager.getClientForShop(shopId);
    const product = await client.product.findUnique({
      where: { id: productId },
      include: {
        saleLines: { select: { id: true }, take: 1 },
      },
    });
    if (!product) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Produit introuvable.' });
    }

    const [hasSales, hasPurchaseLines, hasOnlineLines, hasInventory] = await Promise.all([
      client.saleLine.count({ where: { productId } }),
      client.purchaseOrderItem.count({ where: { productId } }),
      client.onlineOrderLine.count({ where: { productId } }),
      client.stockInventorySessionItem.count({ where: { productId } }),
    ]);

    const hasHistory = hasSales > 0 || hasPurchaseLines > 0 || hasOnlineLines > 0 || hasInventory > 0;

    if (hasHistory) {
      // Soft-delete / Archivage pour préserver la comptabilité et les tickets de vente
      await client.$transaction(async (tx) => {
        await tx.product.update({
          where: { id: productId },
          data: { status: 'ARCHIVED' },
        });
        await tx.productVariant.updateMany({
          where: { productId },
          data: { isActive: false },
        });
      });

      await this.auditService.recordShop({
        shopId,
        actorUserId: user.userId,
        actorRole: user.role,
        declaredOperatorId: operator?.id ?? null,
        declaredOperatorName: operator?.firstName ?? null,
        action: 'PRODUCT_ARCHIVED',
        entityType: 'Product',
        entityId: productId,
        reason: 'Archivé suite à demande de suppression (historique commercial ou mouvements existants)',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
      });

      return {
        success: true,
        action: 'ARCHIVED',
        message: `Le produit « ${product.name} » a un historique de mouvements. Il a été retiré du catalogue et archivé avec succès.`,
      };
    }

    // Pas de ventes ni commandes enregistrées : tentative de suppression définitive propre
    try {
      await client.$transaction(async (tx) => {
        await tx.stockMovement.deleteMany({ where: { productId } });
        await tx.stockBalance.deleteMany({ where: { productId } });
        await tx.productCostHistory.deleteMany({ where: { productId } });
        await tx.productBatch.deleteMany({ where: { productId } });
        await tx.productVariant.deleteMany({ where: { productId } });
        await tx.product.delete({ where: { id: productId } });
      });

      await this.auditService.recordShop({
        shopId,
        actorUserId: user.userId,
        actorRole: user.role,
        declaredOperatorId: operator?.id ?? null,
        declaredOperatorName: operator?.firstName ?? null,
        action: 'PRODUCT_DELETED',
        entityType: 'Product',
        entityId: productId,
        beforeData: { name: product.name, sku: product.sku },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
      });

      return {
        success: true,
        action: 'DELETED',
        message: `Le produit « ${product.name} » a été supprimé définitivement.`,
      };
    } catch {
      // Fallback gracieux en cas de contrainte imprévue
      await client.$transaction(async (tx) => {
        await tx.product.update({
          where: { id: productId },
          data: { status: 'ARCHIVED' },
        });
        await tx.productVariant.updateMany({
          where: { productId },
          data: { isActive: false },
        });
      });
      return {
        success: true,
        action: 'ARCHIVED',
        message: `Le produit « ${product.name} » a été retiré du catalogue et archivé avec succès.`,
      };
    }
  }

  async ventilateStock(
    shopId: string,
    productId: string,
    distributions: Array<{ variantId: string; quantity: number }>,
    user: AuthenticatedUser,
    operator: DeclaredOperatorContext | undefined,
    meta: RequestMeta,
  ) {
    const client = await this.shopDbManager.getClientForShop(shopId);
    const product = await client.product.findUnique({
      where: { id: productId },
      include: { variants: true, stockBalances: true },
    });
    if (!product) {
      throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'Produit introuvable.' });
    }

    const baseBal = product.stockBalances.find((b) => b.variantKey === 'BASE');
    const baseQty = baseBal?.physicalQty ?? 0;
    const totalToVentilate = distributions.reduce((sum, d) => sum + d.quantity, 0);

    if (totalToVentilate <= 0) {
      throw new BadRequestException({
        code: 'INVALID_QUANTITY',
        message: 'La quantité totale à ventiler doit être supérieure à zéro.',
      });
    }
    if (totalToVentilate > baseQty) {
      throw new BadRequestException({
        code: 'INSUFFICIENT_BASE_STOCK',
        message: `Stock principal insuffisant (${baseQty} ${product.unit} disponibles, ${totalToVentilate} demandés).`,
      });
    }

    await client.$transaction(async (tx) => {
      for (const dist of distributions) {
        if (dist.quantity <= 0) continue;
        const targetVariant = product.variants.find((v) => v.id === dist.variantId);
        if (!targetVariant) continue;

        // Déduire du BASE
        await this.inventoryService.applyMovementInTx(tx, {
          productId,
          variantId: undefined,
          movementType: 'INVENTORY_ADJUSTMENT',
          quantityDelta: -dist.quantity,
          unitCostXof: product.costPriceXof,
          referenceType: 'STOCK_VENTILATION',
          referenceId: targetVariant.id,
          reason: `Ventilation vers variante « ${targetVariant.name} » (-${dist.quantity})`,
          actorUserId: user.userId,
          declaredOperatorId: operator?.id ?? null,
          declaredOperatorName: operator?.firstName ?? null,
        });

        // Ajouter à la variante
        await this.inventoryService.applyMovementInTx(tx, {
          productId,
          variantId: targetVariant.id,
          movementType: 'INVENTORY_ADJUSTMENT',
          quantityDelta: dist.quantity,
          unitCostXof: targetVariant.costPriceXof ?? product.costPriceXof,
          referenceType: 'STOCK_VENTILATION',
          referenceId: targetVariant.id,
          reason: `Ventilation reçue du stock principal (+${dist.quantity})`,
          actorUserId: user.userId,
          declaredOperatorId: operator?.id ?? null,
          declaredOperatorName: operator?.firstName ?? null,
        });
      }
    });

    await this.auditService.recordShop({
      shopId,
      actorUserId: user.userId,
      actorRole: user.role,
      declaredOperatorId: operator?.id ?? null,
      declaredOperatorName: operator?.firstName ?? null,
      action: 'STOCK_VENTILATED',
      entityType: 'Product',
      entityId: productId,
      afterData: { totalVentilated: totalToVentilate, distributions },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    return {
      success: true,
      totalVentilated: totalToVentilate,
      message: `${totalToVentilate} unités ventilées avec succès sur les variantes.`,
    };
  }

  async listProductsCostsOverview(shopId: string) {
    const client = await this.shopDbManager.getClientForShop(shopId);
    const [products, missingGroups] = await Promise.all([
      client.product.findMany({
        where: { status: { not: 'ARCHIVED' } },
        include: {
          category: { select: { name: true } },
          stockBalances: { select: { physicalQty: true, reservedQty: true, fractionalRemainderMilli: true } },
        },
        orderBy: [{ name: 'asc' }],
      }),
      client.saleLine.groupBy({
        by: ['productId'],
        where: {
          unitCostXof: null,
          sale: { status: { not: 'CANCELLED' } },
        },
        _count: { id: true },
      }),
    ]);

    const pendingByProduct = new Map<string, number>();
    for (const g of missingGroups) {
      pendingByProduct.set(g.productId, g._count.id);
    }

    const items = products
      .map((p) => {
        const stockAvailable = p.stockBalances.reduce(
          (acc, b) => acc + (b.physicalQty - b.reservedQty),
          0,
        );
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          unit: p.unit,
          categoryName: p.category?.name ?? null,
          salePriceXof: p.salePriceXof,
          wholesalePriceXof: p.wholesalePriceXof,
          wholesaleMinQty: p.wholesaleMinQty,
          costPriceXof: p.costPriceXof,
          pendingSaleLinesCount: pendingByProduct.get(p.id) ?? 0,
          stockAvailable,
        };
      })
      .sort((a, b) => {
        // Priorité aux produits sans coût d'achat, puis ceux avec le plus de ventes en attente
        const aMissing = a.costPriceXof === null ? 0 : 1;
        const bMissing = b.costPriceXof === null ? 0 : 1;
        if (aMissing !== bMissing) return aMissing - bMissing;
        if (a.pendingSaleLinesCount !== b.pendingSaleLinesCount) {
          return b.pendingSaleLinesCount - a.pendingSaleLinesCount;
        }
        return a.name.localeCompare(b.name, 'fr');
      });

    const missingCostCount = items.filter((i) => i.costPriceXof === null).length;
    const totalPendingSaleLines = items.reduce((acc, i) => acc + i.pendingSaleLinesCount, 0);

    return {
      missingCostCount,
      totalPendingSaleLines,
      items,
    };
  }

  async bulkUpdateProductCosts(
    shopId: string,
    items: Array<{ productId: string; costPriceXof: number | null }>,
    user: AuthenticatedUser,
    operator: DeclaredOperatorContext | undefined,
    meta: RequestMeta,
  ) {
    const client = await this.shopDbManager.getClientForShop(shopId);
    const productIds = Array.from(new Set(items.map((i) => i.productId)));

    const existingProducts = await client.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, costPriceXof: true },
    });
    const existingMap = new Map(existingProducts.map((p) => [p.id, p]));

    const result = await client.$transaction(async (tx) => {
      let updatedProductsCount = 0;
      let syncedSaleLinesCount = 0;
      let syncedMovementsCount = 0;

      for (const item of items) {
        const existing = existingMap.get(item.productId);
        if (!existing) continue;

        const nextCost =
          item.costPriceXof === null ? null : Math.max(0, Math.round(item.costPriceXof));

        if (existing.costPriceXof !== nextCost) {
          await tx.product.update({
            where: { id: item.productId },
            data: { costPriceXof: nextCost },
          });
          updatedProductsCount += 1;

          if (nextCost !== null) {
            await tx.productCostHistory.create({
              data: {
                productId: item.productId,
                previousCostXof: existing.costPriceXof,
                newCostXof: nextCost,
                receivedQty: 0,
                receivedUnitCostXof: nextCost,
                sourceType: 'OWNER_COST_SYNC',
                sourceId: item.productId,
              },
            });
          }
        }

        if (nextCost !== null) {
          const syncStats = await this.syncMissingCostsInTx(tx, item.productId, nextCost);
          syncedSaleLinesCount += syncStats.syncedSaleLinesCount;
          syncedMovementsCount += syncStats.syncedMovementsCount;
        }
      }

      return { updatedProductsCount, syncedSaleLinesCount, syncedMovementsCount };
    });

    await this.auditService.recordShop({
      shopId,
      actorUserId: user.userId,
      actorRole: user.role,
      declaredOperatorId: operator?.id ?? null,
      declaredOperatorName: operator?.firstName ?? null,
      action: 'PRODUCT_COSTS_BULK_SYNCED',
      entityType: 'Product',
      entityId: productIds[0] || shopId,
      afterData: {
        submittedCount: items.length,
        ...result,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    return result;
  }
}

@ApiTags('Catalogue Produits & Catégories')
@ApiBearerAuth()
@Controller('shops/:shopId')
@UseGuards(ShopScopeGuard, PermissionsGuard, OperatorGuard)
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) { }

  @Get('categories')
  @Roles('OWNER', 'AGENT')
  @RequirePermissions('products:read')
  @ApiOperation({ summary: 'Lister les catégories de la boutique' })
  listCategories(@Param('shopId') shopId: string) {
    return this.catalogService.listCategories(shopId);
  }

  @Post('categories')
  @Roles('OWNER', 'AGENT')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Créer une catégorie produit' })
  createCategory(
    @Param('shopId') shopId: string,
    @Body(new ZodValidationPipe(createCategorySchema)) body: z.infer<typeof createCategorySchema>,
  ) {
    return this.catalogService.createCategory(shopId, body);
  }

  @Post('categories/seed-suggested')
  @Roles('OWNER', 'AGENT')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Créer en 1 clic les catégories recommandées pour le secteur de la boutique' })
  seedSuggestedCategories(@Param('shopId') shopId: string) {
    return this.catalogService.seedSuggestedCategories(shopId);
  }

  @Patch('categories/:categoryId')
  @Roles('OWNER', 'AGENT')
  @RequirePermissions('products:update')
  @ApiOperation({ summary: 'Modifier une catégorie produit' })
  updateCategory(
    @Param('shopId') shopId: string,
    @Param('categoryId') categoryId: string,
    @Body(new ZodValidationPipe(updateCategorySchema)) body: z.infer<typeof updateCategorySchema>,
  ) {
    return this.catalogService.updateCategory(shopId, categoryId, body);
  }

  @Get('products/costs-overview')
  @Roles('OWNER', 'AGENT')
  @RequirePermissions('finance:read_margins')
  @ApiOperation({
    summary: 'Lister les produits avec coûts d’achat et nombre de ventes restées sans coût',
  })
  listProductsCostsOverview(@Param('shopId') shopId: string) {
    return this.catalogService.listProductsCostsOverview(shopId);
  }

  @Patch('products/costs-bulk')
  @Roles('OWNER', 'AGENT')
  @RequirePermissions('finance:read_margins')
  @ApiOperation({
    summary: 'Enregistrer les coûts d’achat en masse et synchroniser rétroactivement les ventes sans coût',
  })
  bulkUpdateProductCosts(
    @Param('shopId') shopId: string,
    @Body(new ZodValidationPipe(bulkUpdateProductCostsSchema))
    body: z.infer<typeof bulkUpdateProductCostsSchema>,
    @CurrentUser() user: AuthenticatedUser,
    @CurrentOperator() operator: DeclaredOperatorContext | undefined,
    @Req() req: RequestWithAuth,
  ) {
    return this.catalogService.bulkUpdateProductCosts(shopId, body.items, user, operator, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Get('products')
  @Roles('OWNER', 'AGENT')
  @RequirePermissions('products:read')
  @ApiOperation({ summary: 'Lister les produits avec stock temps réel (coût masqué si non autorisé)' })
  listProducts(
    @Param('shopId') shopId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query('search') search?: string,
    @Query('categoryId') categoryId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.catalogService.listProducts(shopId, user, {
      search,
      categoryId,
      status,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
      cursor,
    });
  }

  @Post('products')
  @Roles('OWNER', 'AGENT')
  @RequirePermissions('products:create')
  @ApiOperation({ summary: 'Créer un produit dans la base dédiée de la boutique' })
  createProduct(
    @Param('shopId') shopId: string,
    @Body(new ZodValidationPipe(createProductSchema)) body: z.infer<typeof createProductSchema>,
    @CurrentUser() user: AuthenticatedUser,
    @CurrentOperator() operator: DeclaredOperatorContext | undefined,
    @Req() req: RequestWithAuth,
  ) {
    return this.catalogService.createProduct(shopId, body, user, operator, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Patch('products/:productId')
  @Roles('OWNER', 'AGENT')
  @RequirePermissions('products:update')
  @ApiOperation({ summary: 'Modifier un produit (sans jamais éditer directement le stock)' })
  updateProduct(
    @Param('shopId') shopId: string,
    @Param('productId') productId: string,
    @Body(new ZodValidationPipe(updateProductSchema)) body: z.infer<typeof updateProductSchema>,
    @CurrentUser() user: AuthenticatedUser,
    @CurrentOperator() operator: DeclaredOperatorContext | undefined,
    @Req() req: RequestWithAuth,
  ) {
    return this.catalogService.updateProduct(shopId, productId, body, user, operator, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Delete('products/:productId')
  @Roles('OWNER')
  @RequirePermissions('products:archive')
  @ApiOperation({ summary: 'Supprimer ou archiver un produit selon présence d’historique de vente' })
  deleteProduct(
    @Param('shopId') shopId: string,
    @Param('productId') productId: string,
    @CurrentUser() user: AuthenticatedUser,
    @CurrentOperator() operator: DeclaredOperatorContext | undefined,
    @Req() req: RequestWithAuth,
  ) {
    return this.catalogService.deleteProduct(shopId, productId, user, operator, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }

  @Post('products/:productId/ventilate-stock')
  @Roles('OWNER', 'AGENT')
  @RequirePermissions('products:update')
  @ApiOperation({ summary: 'Ventiler le stock principal BASE vers les variantes du produit' })
  ventilateStock(
    @Param('shopId') shopId: string,
    @Param('productId') productId: string,
    @Body(new ZodValidationPipe(ventilateProductStockSchema)) body: z.infer<typeof ventilateProductStockSchema>,
    @CurrentUser() user: AuthenticatedUser,
    @CurrentOperator() operator: DeclaredOperatorContext | undefined,
    @Req() req: RequestWithAuth,
  ) {
    return this.catalogService.ventilateStock(shopId, productId, body.distributions, user, operator, {
      ipAddress: req.ip || null,
      userAgent: req.header('user-agent') || null,
      correlationId: req.correlationId || null,
    });
  }
}

@Module({
  controllers: [CatalogController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule { }
