import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Logger,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { uploadImageSchema } from '@shopcontrol/shared';
import { Public, Roles } from '../../common/auth/auth.decorators';
import { RequestWithAuth } from '../../common/auth/request-context.types';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { ControlPrismaService } from '../../common/database/control-prisma.service';
import { RedisService } from '../../common/redis/redis.module';

const MAX_BYTES = 5 * 1024 * 1024; // 5 Mo (Section 14.1)
const SAFE_FILENAME_RE = /^[a-z]+_[a-f0-9-]+\.(jpg|png|webp)$/;

function resolveUploadsDir(): string {
  const candidates = [
    path.resolve('/app/apps/api/uploads'),
    path.resolve(process.cwd(), 'uploads'),
    path.resolve(process.cwd(), '../../uploads'),
    path.resolve('/app/uploads'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      return dir;
    }
  }
  const fallback = candidates[0];
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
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
    private readonly redis: RedisService,
  ) {}

  @Post('image')
  @Public()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @ApiOperation({ summary: 'Téléverser une image sécurisée (produit, logo boutique ou pièce jointe photo)' })
  async uploadImage(
    @Body(new ZodValidationPipe(uploadImageSchema))
    body: { dataUrl: string; purpose: 'product' | 'logo' | 'message' },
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
    if (!SAFE_FILENAME_RE.test(filename)) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Image introuvable.' });
    }
    const candidates = [
      path.resolve('/app/apps/api/uploads', filename),
      path.resolve(process.cwd(), 'uploads', filename),
      path.resolve(process.cwd(), '../../uploads', filename),
      path.resolve('/app/uploads', filename),
    ];
    const fullPath = candidates.find((p) => fs.existsSync(p));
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
  @ApiOperation({ summary: 'Nettoyer les fichiers téléversés orphelins (> 24h et non référencés en base)' })
  async cleanupOrphans() {
    return this.cleanupOrphanFiles();
  }

  /**
   * Scanne le répertoire des uploads et supprime les fichiers temporaires orphelins âgés de plus de 24h
   */
  async cleanupOrphanFiles(): Promise<{ scannedCount: number; deletedCount: number }> {
    const dir = resolveUploadsDir();
    let entries: string[] = [];
    try {
      entries = await fs.promises.readdir(dir);
    } catch {
      return { scannedCount: 0, deletedCount: 0 };
    }

    const oneDayAgo = Date.now() - 24 * 3600 * 1000;
    let deletedCount = 0;

    for (const filename of entries) {
      if (!SAFE_FILENAME_RE.test(filename)) continue;
      const fullPath = path.join(dir, filename);
      try {
        const stats = await fs.promises.stat(fullPath);
        if (stats.mtimeMs < oneDayAgo) {
          // Vérifier si le fichier est référencé dans les logos ou pièces jointes du Control Plane
          const [referencedLogo, referencedAttachment] = await Promise.all([
            this.controlPrisma.shop.findFirst({
              where: { logoUrl: { contains: filename } },
              select: { id: true },
            }),
            this.controlPrisma.message.findFirst({
              where: { attachmentUrl: { contains: filename } },
              select: { id: true },
            }),
          ]);

          if (!referencedLogo && !referencedAttachment) {
            await fs.promises.unlink(fullPath);
            deletedCount++;
            this.logger.log(`Fichier orphelin supprimé : ${filename}`);
          }
        }
      } catch (err: any) {
        this.logger.warn(`Impossible de vérifier/supprimer ${filename}: ${err?.message}`);
      }
    }

    return { scannedCount: entries.length, deletedCount };
  }
}

@Module({
  controllers: [UploadsController],
  providers: [UploadsController],
  exports: [UploadsController],
})
export class UploadsModule {}
