import * as path from 'path';
import * as fs from 'fs';
import * as dotenv from 'dotenv';
import { z } from 'zod';

// Charge le .env à la racine du monorepo ou localement dans apps/api
const candidateEnvPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env'),
  path.resolve(__dirname, '../../../../../.env'),
];

for (const envPath of candidateEnvPaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

const DEV_INSECURE_SECRETS = new Set([
  'dev_access_secret_replace_in_production_minimum_64_chars_0123456789abcdef',
  'dev_refresh_secret_replace_in_production_minimum_64_chars_fedcba9876543210',
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  'shopcontrol_dev_change_me',
]);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    POSTGRES_HOST: z.string().min(1).default('localhost'),
    POSTGRES_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
    POSTGRES_USER: z.string().min(1).default('shopcontrol'),
    POSTGRES_PASSWORD: z.string().min(1),
    POSTGRES_CONTROL_DB: z.string().min(1).default('shopcontrol_control'),
    DATABASE_URL: z.string().min(10),
    POSTGRES_ADMIN_URL: z.string().min(10),
    SHOP_DB_PREFIX: z
      .string()
      .regex(/^[a-z][a-z0-9_]{2,24}$/, 'SHOP_DB_PREFIX doit être un préfixe PostgreSQL sûr.')
      .default('shopcontrol_shop_'),
    SHOP_DB_MAX_POOLED_CLIENTS: z.coerce.number().int().min(5).max(200).default(40),
    SHOP_DB_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(20).default(3),
    REDIS_URL: z.string().min(8).default('redis://localhost:6379'),
    CORS_ORIGINS: z.string().default('http://localhost:3000'),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET doit contenir au moins 32 caractères.'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET doit contenir au moins 32 caractères.'),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(604800).default(1800),
    SESSION_TTL_OWNER_HOURS: z.coerce.number().int().min(1).max(8760).default(720),
    SESSION_TTL_AGENT_HOURS: z.coerce.number().int().min(1).max(8760).default(720),
    SESSION_TTL_SUPER_ADMIN_HOURS: z.coerce.number().int().min(1).max(8760).default(720),
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    TOTP_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, 'TOTP_ENCRYPTION_KEY doit contenir exactement 64 caractères hexadécimaux (32 octets).'),
    ENABLE_SWAGGER: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
    // Passerelle SMS / WhatsApp / e-mail (facultative) qui reçoit les relances destinées aux clients débiteurs.
    REMINDER_WEBHOOK_URL: z.string().url().optional().or(z.literal('').transform(() => undefined)),
    REMINDER_WEBHOOK_TOKEN: z.string().optional(),
    // Sauvegarde quotidienne vers un canal Telegram privé.
    BACKUP_ENABLED: z
      .enum(['true', 'false'])
      .default(process.env.NODE_ENV === 'production' ? 'true' : 'false')
      .transform((v) => v === 'true'),
    BACKUP_TELEGRAM_BOT_TOKEN: z.string().optional().transform((v) => v || undefined),
    BACKUP_TELEGRAM_CHAT_ID: z.string().optional().transform((v) => v || undefined),
    BACKUP_INTERVAL_HOURS: z.coerce.number().int().min(1).max(24).default(6),
    POSTGRES_SSL_REJECT_UNAUTHORIZED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    PG_DUMP_PATH: z.string().default('pg_dump'),
    BOOTSTRAP_SUPER_ADMIN_EMAIL: z.string().email().optional(),
    BOOTSTRAP_SUPER_ADMIN_PASSWORD: z.string().optional(),
    BOOTSTRAP_SUPER_ADMIN_NAME: z.string().optional(),
    // Notifications Web Push (VAPID) — facultatives (auto-générées et persistées en BDD Control si omises)
    VAPID_PUBLIC_KEY: z.string().optional().transform((v) => v?.trim() || undefined),
    VAPID_PRIVATE_KEY: z.string().optional().transform((v) => v?.trim() || undefined),
    VAPID_SUBJECT: z.string().optional().transform((v) => v?.trim() || 'mailto:support@shopcontrol.local'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (
        DEV_INSECURE_SECRETS.has(data.JWT_ACCESS_SECRET) ||
        data.JWT_ACCESS_SECRET.toLowerCase().includes('dev_') ||
        data.JWT_ACCESS_SECRET.toLowerCase().includes('change')
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_ACCESS_SECRET'],
          message: 'En production, JWT_ACCESS_SECRET ne peut pas utiliser la valeur de développement.',
        });
      }
      if (
        DEV_INSECURE_SECRETS.has(data.JWT_REFRESH_SECRET) ||
        data.JWT_REFRESH_SECRET.toLowerCase().includes('dev_') ||
        data.JWT_REFRESH_SECRET.toLowerCase().includes('change')
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'En production, JWT_REFRESH_SECRET ne peut pas utiliser la valeur de développement.',
        });
      }
      if (
        DEV_INSECURE_SECRETS.has(data.TOTP_ENCRYPTION_KEY) ||
        data.TOTP_ENCRYPTION_KEY.toLowerCase().includes('change')
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['TOTP_ENCRYPTION_KEY'],
          message: 'En production, TOTP_ENCRYPTION_KEY ne peut pas utiliser la clé hexadécimale d’exemple.',
        });
      }
      const pgLower = data.POSTGRES_PASSWORD.toLowerCase();
      if (
        DEV_INSECURE_SECRETS.has(data.POSTGRES_PASSWORD) ||
        pgLower.includes('change') ||
        pgLower.includes('replace')
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['POSTGRES_PASSWORD'],
          message: 'En production, POSTGRES_PASSWORD doit être un mot de passe sécurisé et ne doit pas contenir "change" ou "replace".',
        });
      }
      if (data.BOOTSTRAP_SUPER_ADMIN_PASSWORD) {
        const adminPass = data.BOOTSTRAP_SUPER_ADMIN_PASSWORD;
        if (adminPass.length < 12) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['BOOTSTRAP_SUPER_ADMIN_PASSWORD'],
            message: 'En production, BOOTSTRAP_SUPER_ADMIN_PASSWORD doit contenir au moins 12 caractères.',
          });
        }
        if (adminPass.toLowerCase().includes('change')) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['BOOTSTRAP_SUPER_ADMIN_PASSWORD'],
            message: 'En production, BOOTSTRAP_SUPER_ADMIN_PASSWORD ne doit pas contenir "change".',
          });
        }
      }
      if (data.BACKUP_ENABLED) {
        if (!data.BACKUP_TELEGRAM_BOT_TOKEN) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['BACKUP_TELEGRAM_BOT_TOKEN'],
            message: 'Lorsque BACKUP_ENABLED est activé, BACKUP_TELEGRAM_BOT_TOKEN est obligatoire.',
          });
        }
        if (!data.BACKUP_TELEGRAM_CHAT_ID) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['BACKUP_TELEGRAM_CHAT_ID'],
            message: 'Lorsque BACKUP_ENABLED est activé, BACKUP_TELEGRAM_CHAT_ID est obligatoire.',
          });
        }
      }
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = envSchema.parse(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTest(): void {
  cachedEnv = null;
}
