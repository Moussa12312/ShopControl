import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawn } from 'child_process';
import { pipeline } from 'stream/promises';
import { createGzip } from 'zlib';
import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Logger,
  Module,
  OnModuleDestroy,
  OnModuleInit,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/auth/auth.decorators';
import { getEnv } from '../../common/config/env.config';
import { ControlPrismaService } from '../../common/database/control-prisma.service';

const TICK_MS = 15 * 60_000;
const TELEGRAM_MAX_PART_BYTES = 45 * 1024 * 1024; // 45 MiB (< limite 50 Mo Bot API)

/**
 * Sauvegarde périodique en streaming asynchrone :
 * pg_dump -> zlib gzip -> fichier temporaire -> découpe automatique <= 45 MiB -> Telegram.
 * N'encombre jamais la RAM ni l'event-loop Node.js.
 */
@Injectable()
export class BackupService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BackupService.name);
  private timer: NodeJS.Timeout | null = null;
  private lastRunSlot = '';
  lastResult: { at: string; ok: boolean; message: string } | null = null;

  constructor(private readonly controlPrisma: ControlPrismaService) {}

  onModuleInit(): void {
    const env = getEnv();
    if (env.NODE_ENV === 'test' || !env.BACKUP_ENABLED) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  isConfigured(): boolean {
    const env = getEnv();
    return Boolean(env.BACKUP_TELEGRAM_BOT_TOKEN && env.BACKUP_TELEGRAM_CHAT_ID);
  }

  private async tick(): Promise<void> {
    const env = getEnv();
    const now = new Date();
    const interval = Math.max(1, env.BACKUP_INTERVAL_HOURS || 6);
    const slotHour = Math.floor(now.getUTCHours() / interval) * interval;
    const slotKey = `${now.toISOString().slice(0, 10)}-${String(slotHour).padStart(2, '0')}`;
    if (now.getUTCHours() !== slotHour || this.lastRunSlot === slotKey) return;
    this.lastRunSlot = slotKey;
    await this.runBackup();
  }

  private async dumpToTempGzip(dbName: string): Promise<string> {
    const env = getEnv();
    const tmpFile = path.join(
      os.tmpdir(),
      `sc-backup-${dbName}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.sql.gz`,
    );

    const child = spawn(
      env.PG_DUMP_PATH,
      [
        '-h',
        env.POSTGRES_HOST,
        '-p',
        String(env.POSTGRES_PORT),
        '-U',
        env.POSTGRES_USER,
        '--no-owner',
        '-d',
        dbName,
      ],
      {
        env: { ...process.env, PGPASSWORD: env.POSTGRES_PASSWORD },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });

    const exitPromise = new Promise<void>((resolve, reject) => {
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`pg_dump code ${code}: ${stderr.slice(0, 240)}`));
      });
    });

    try {
      await Promise.all([
        pipeline(child.stdout, createGzip({ level: 6 }), fs.createWriteStream(tmpFile)),
        exitPromise,
      ]);
      return tmpFile;
    } catch (err) {
      await fs.promises.unlink(tmpFile).catch(() => undefined);
      throw err;
    }
  }

  private async sendChunkToTelegram(
    fileName: string,
    chunk: Buffer,
    caption: string,
  ): Promise<void> {
    const env = getEnv();
    const form = new FormData();
    form.append('chat_id', env.BACKUP_TELEGRAM_CHAT_ID as string);
    form.append('caption', caption.slice(0, 1000));
    form.append('document', new Blob([new Uint8Array(chunk)]), fileName);
    const res = await fetch(
      `https://api.telegram.org/bot${env.BACKUP_TELEGRAM_BOT_TOKEN}/sendDocument`,
      {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(120_000),
      },
    );
    if (!res.ok) throw new Error(`Telegram a répondu ${res.status}`);
  }

  private async uploadFileToTelegram(
    filePath: string,
    baseName: string,
    label: string,
    stamp: string,
  ): Promise<void> {
    const stat = await fs.promises.stat(filePath);
    if (stat.size <= TELEGRAM_MAX_PART_BYTES) {
      const data = await fs.promises.readFile(filePath);
      await this.sendChunkToTelegram(baseName, data, `ShopControl • ${label} • ${stamp}`);
      return;
    }

    const totalParts = Math.ceil(stat.size / TELEGRAM_MAX_PART_BYTES);
    const fh = await fs.promises.open(filePath, 'r');
    try {
      for (let part = 0; part < totalParts; part += 1) {
        const offset = part * TELEGRAM_MAX_PART_BYTES;
        const len = Math.min(TELEGRAM_MAX_PART_BYTES, stat.size - offset);
        const buf = Buffer.allocUnsafe(len);
        await fh.read(buf, 0, len, offset);
        const partName = `${baseName}.part${String(part + 1).padStart(2, '0')}of${String(totalParts).padStart(2, '0')}`;
        await this.sendChunkToTelegram(
          partName,
          buf,
          `ShopControl • ${label} • ${stamp} (${part + 1}/${totalParts})`,
        );
      }
    } finally {
      await fh.close().catch(() => undefined);
    }
  }

  async runBackup(): Promise<{ ok: boolean; message: string }> {
    if (!this.isConfigured()) {
      throw new BadRequestException(
        'Telegram non configuré (BACKUP_TELEGRAM_BOT_TOKEN / CHAT_ID).',
      );
    }
    const env = getEnv();
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    try {
      const shops = await this.controlPrisma.shop.findMany({
        where: { dbStatus: 'READY' },
        select: { dbName: true, name: true },
      });
      const targets = [
        { db: env.POSTGRES_CONTROL_DB, label: 'control' },
        ...shops.map((s) => ({ db: s.dbName, label: s.name })),
      ];
      for (const t of targets) {
        const tmpFile = await this.dumpToTempGzip(t.db);
        try {
          await this.uploadFileToTelegram(tmpFile, `${t.db}-${stamp}.sql.gz`, t.label, stamp);
        } finally {
          await fs.promises.unlink(tmpFile).catch(() => undefined);
        }
      }
      this.lastResult = {
        at: new Date().toISOString(),
        ok: true,
        message: `${targets.length} base(s) sauvegardée(s) en streaming.`,
      };
    } catch (err) {
      this.logger.error(`Sauvegarde en échec : ${(err as Error).message}`);
      this.lastResult = {
        at: new Date().toISOString(),
        ok: false,
        message: (err as Error).message,
      };
    }
    return this.lastResult as { ok: boolean; message: string };
  }
}

@ApiTags('Sauvegarde')
@ApiBearerAuth()
@Controller('backup')
export class BackupController {
  constructor(private readonly backup: BackupService) {}

  @Get('status')
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'État de la sauvegarde automatique Telegram (Super Admin uniquement)' })
  status() {
    const env = getEnv();
    return {
      enabled: env.BACKUP_ENABLED,
      intervalHours: env.BACKUP_INTERVAL_HOURS,
      configured: this.backup.isConfigured(),
      last: this.backup.lastResult,
    };
  }

  @Post('run')
  @Roles('SUPER_ADMIN')
  @ApiOperation({ summary: 'Lancer une sauvegarde immédiate vers Telegram' })
  run() {
    return this.backup.runBackup();
  }
}

@Module({
  controllers: [BackupController],
  providers: [BackupService],
})
export class BackupModule {}
