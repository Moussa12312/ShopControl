import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Body, Controller, Get, HttpException, HttpStatus, Logger, Module, NotFoundException, Param, Post, Query, Req, Res, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { uploadImageSchema } from '@shopcontrol/shared';
import { Public, Roles } from '../../common/auth/auth.decorators';
import { RequestWithAuth } from '../../common/auth/request-context.types';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { ControlPrismaService } from '../../common/database/control-prisma.service';
import { ShopDatabaseManagerService } from '../../common/database/shop-database-manager.service';
import { RedisService } from '../../common/redis/redis.module';
import {
  extractSafeUploadFilename,
  resolveExistingUploadFilePath,
  resolveUploadsDir,
  SAFE_UPLOAD_FILENAME_RE,
} from '../../common/storage/upload-path.util';

const MAX_BYTES = 5 * 1024 * 1024; // 5 Mo (Section 14.1)

/**
 * Collecte tous les noms de fichiers médias référencés (logos, messages, photos produits multi-boutiques)
 * afin qu'aucune photo produit ne soit jamais considérée orpheline lors du nettoyage.
 */
export function collectReferencedUploadFilenames(sources: {
  shopLogos: Array<string | null | undefined>;
  messageAttachments: Array<string | null | undefined>;
  productImageUrlLists: unknown[];
  partnerKycUrls?: Array<string | null | undefined>;
}): Set<string> {
  const referenced = new Set<string>();
  const addUrl = (val: unknown) => {
    if (typeof val !== 'string') return;
    const fname = extractSafeUploadFilename(val);
    if (fname) referenced.add(fname);
  };
  for (const logo of sources.shopLogos) addUrl(logo);
  for (const att of sources.messageAttachments) addUrl(att);
  for (const kycUrl of sources.partnerKycUrls ?? []) addUrl(kycUrl);
  for (const list of sources.productImageUrlLists) {
    if (Array.isArray(list)) {
      for (const item of list) addUrl(item);
    }
  }
  return referenced;
}

function detectImageTypeFromMagicBytes(buf: Buffer): { mime: string; ext: 'jpg' | 'png' | 'webp' } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

@ApiTags('Médias & Uploads')
@Controller('uploads')
export class UploadsController {
  private readonly logger = new Logger(UploadsController.name);

  constructor(
    private readonly controlPrisma: ControlPrismaService,
    private readonly shopDbManager: ShopDatabaseManagerService,
    private readonly redis: RedisService,
  ) {}

  @Post('image')
  @Public()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ApiOperation({ summary: 'Téléverser une image sécurisée (produit, logo boutique ou pièce jointe photo)' })
  async uploadImage(
    @Body(new ZodValidationPipe(uploadImageSchema))
    body: { dataUrl: string; purpose: 'product' | 'logo' | 'message' | 'kyc' },
    @Req() req: RequestWithAuth,
  ) {
    const isAuth = Boolean(req.user);

    // 1. Contrôle d'authentification et application des quotas stricts
    if (!isAuth) {
      if (body.purpose !== 'logo') {
        throw new UnauthorizedException({
          code: 'AUTH_REQUIRED_FOR_UPLOAD',
          message: 'Une authentification active est obligatoire pour téléverser des images de produits ou de messages.',
        });
      }
      // Quota anonyme strict pour création de compte / logo : max 5 téléversements par heure par IP
      const clientIp = req.ips?.length ? req.ips[0] : req.ip || 'unknown';
      const anonQuotaKey = `upload_quota:ip:${clientIp}`;
      const count = await this.redis.incrWithTtl(anonQuotaKey, 3600);
      if (count > 5) {
        throw new HttpException(
          {
            code: 'UPLOAD_QUOTA_EXCEEDED',
            message: 'Quota horaire de téléversement anonyme atteint pour cette adresse IP (max 5 logos par heure).',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    } else if (req.user) {
      // Quota utilisateur authentifié : max 100 uploads par heure
      const userQuotaKey = `upload_quota:user:${req.user.userId}`;
      const count = await this.redis.incrWithTtl(userQuotaKey, 3600);
      if (count > 100) {
        throw new HttpException(
          {
            code: 'UPLOAD_QUOTA_EXCEEDED',
            message: 'Quota horaire de téléversement atteint pour ce compte (max 100 images par heure).',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    // 2. Validation du format et de la taille
    const match = body.dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      throw new BadRequestException({
        code: 'INVALID_IMAGE_FORMAT',
        message: 'Format d’image non pris en charge. Utilisez JPEG, PNG ou WebP.',
      });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_BYTES) {
      throw new BadRequestException({
        code: 'IMAGE_TOO_LARGE',
        message: 'L’image dépasse la taille maximale autorisée (5 Mo).',
      });
    }

    // 3. Vérification des octets magiques
    const detected = detectImageTypeFromMagicBytes(buffer);
    if (!detected) {
      throw new BadRequestException({
        code: 'INVALID_IMAGE_CONTENT',
        message: 'Le fichier envoyé n’est pas une image JPEG, PNG ou WebP valide.',
      });
    }

    // 4. Écriture asynchrone non bloquante sur disque
    const dir = resolveUploadsDir();
    const filename = `${body.purpose}_${crypto.randomUUID()}.${detected.ext}`;
    const fullPath = path.join(dir, filename);
    await fs.promises.writeFile(fullPath, buffer);

    return {
      url: `/api/v1/uploads/${filename}`,
      filename,
      mimeType: detected.mime,
      sizeBytes: buffer.length,
    };
  }

  @Get(':filename')
  @Public()
  @ApiOperation({ summary: 'Servir une image téléversée (logo boutique ou photo produit)' })
  getImage(@Param('filename') filename: string, @Res() res: Response) {
    const fullPath = resolveExistingUploadFilePath(filename);
    if (!fullPath) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Image introuvable.' });
    }

    const ext = filename.split('.').pop();
    const mime =
      ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';

    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile(fullPath);
  }

  @Post('cleanup')
  @Roles('SUPER_ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Nettoyer les fichiers téléversés orphelins (> 24h et non référencés Control + Boutiques)' })
  async cleanupOrphans(@Query('dryRun') dryRun?: string) {
    return this.cleanupOrphanFiles(dryRun === 'true');
  }

  /**
   * Scanne le répertoire des uploads et supprime (sauf dryRun) les fichiers orphelins > 24h
   * après vérification dans le Control Plane ET dans toutes les bases boutiques prêtes.
   */
  async cleanupOrphanFiles(
    dryRun = false,
  ): Promise<{ scannedCount: number; deletedCount: number; dryRun: boolean }> {
    const dir = resolveUploadsDir();
    let entries: string[] = [];
    try {
      entries = await fs.promises.readdir(dir);
    } catch {
      return { scannedCount: 0, deletedCount: 0, dryRun };
    }

    const [shopsWithLogos, messagesWithAttachments, partnerKycDocs] = await Promise.all([
      this.controlPrisma.shop.findMany({
        select: { id: true, logoUrl: true, dbStatus: true },
      }),
      this.controlPrisma.message.findMany({
        where: { attachmentUrl: { not: null } },
        select: { attachmentUrl: true },
      }),
      this.controlPrisma.partner.findMany({
        where: { OR: [{ kycDocumentUrl: { not: null } }, { kycBackUrl: { not: null } }] },
        select: { kycDocumentUrl: true, kycBackUrl: true },
      }),
    ]);

    const productImageUrlLists: unknown[] = [];
    for (const s of shopsWithLogos) {
      if (s.dbStatus !== 'READY') continue;
      try {
        const shopClient = await this.shopDbManager.getClientForShop(s.id);
        const prods = await shopClient.product.findMany({
          select: { imageUrls: true },
        });
        for (const p of prods) {
          productImageUrlLists.push(p.imageUrls);
        }
      } catch (err: any) {
        // Abandon sécurisé : si une base boutique est injoignable, ne pas prendre le risque de supprimer ses photos !
        this.logger.warn(
          `Nettoyage annulé : base boutique ${s.id} injoignable (${err?.message}).`,
        );
        return { scannedCount: entries.length, deletedCount: 0, dryRun };
      }
    }

    const referenced = collectReferencedUploadFilenames({
      shopLogos: shopsWithLogos.map((s) => s.logoUrl),
      messageAttachments: messagesWithAttachments.map((m) => m.attachmentUrl),
      productImageUrlLists,
      partnerKycUrls: partnerKycDocs.flatMap((p) => [p.kycDocumentUrl, p.kycBackUrl]),
    });

    const oneDayAgo = Date.now() - 24 * 3600 * 1000;
    let deletedCount = 0;

    for (const filename of entries) {
      if (!SAFE_UPLOAD_FILENAME_RE.test(filename)) continue;
      if (referenced.has(filename)) continue;

      const fullPath = path.join(dir, filename);
      try {
        const stats = await fs.promises.stat(fullPath);
        if (stats.mtimeMs < oneDayAgo) {
          if (!dryRun) {
            await fs.promises.unlink(fullPath);
            this.logger.log(`Fichier orphelin supprimé : ${filename}`);
          }
          deletedCount++;
        }
      } catch (err: any) {
        this.logger.warn(`Impossible de vérifier/supprimer ${filename}: ${err?.message}`);
      }
    }

    return { scannedCount: entries.length, deletedCount, dryRun };
  }
}

@Module({
  controllers: [UploadsController],
  providers: [UploadsController],
  exports: [UploadsController],
})
export class UploadsModule {}
