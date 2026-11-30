import { getEnv, resetEnvCacheForTest } from './env.config';

describe('env.config validation', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
    resetEnvCacheForTest();
  });

  afterAll(() => {
    process.env = originalEnv;
    resetEnvCacheForTest();
  });

  it('devrait rejeter en production un POSTGRES_PASSWORD contenant "change" ou "replace"', () => {
    process.env.NODE_ENV = 'production';
    process.env.BACKUP_ENABLED = 'false';
    process.env.POSTGRES_PASSWORD = 'super_secret_change_password';
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);
    process.env.TOTP_ENCRYPTION_KEY = 'f'.repeat(64);
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/db';
    process.env.POSTGRES_ADMIN_URL = 'postgresql://user:pass@localhost:5432/postgres';

    expect(() => getEnv()).toThrow(/POSTGRES_PASSWORD/);

    resetEnvCacheForTest();
    process.env.POSTGRES_PASSWORD = 'super_replace_pass';
    expect(() => getEnv()).toThrow(/POSTGRES_PASSWORD/);
  });

  it('devrait rejeter en production un BOOTSTRAP_SUPER_ADMIN_PASSWORD de moins de 12 caractères ou contenant "change"', () => {
    process.env.NODE_ENV = 'production';
    process.env.BACKUP_ENABLED = 'false';
    process.env.POSTGRES_PASSWORD = 'ultra_safe_postgres_pass_2026';
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);
    process.env.TOTP_ENCRYPTION_KEY = 'f'.repeat(64);
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/db';
    process.env.POSTGRES_ADMIN_URL = 'postgresql://user:pass@localhost:5432/postgres';
    process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD = 'short';

    expect(() => getEnv()).toThrow(/au moins 12 caractères/);

    resetEnvCacheForTest();
    process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD = 'VeryLongPasswordWithChangeInIt!';
    expect(() => getEnv()).toThrow(/change/);
  });

  it('devrait exiger BACKUP_TELEGRAM_BOT_TOKEN et CHAT_ID si BACKUP_ENABLED est actif en production', () => {
    process.env.NODE_ENV = 'production';
    process.env.BACKUP_ENABLED = 'true';
    delete process.env.BACKUP_TELEGRAM_BOT_TOKEN;
    delete process.env.BACKUP_TELEGRAM_CHAT_ID;
    process.env.POSTGRES_PASSWORD = 'ultra_safe_postgres_pass_2026';
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);
    process.env.TOTP_ENCRYPTION_KEY = 'f'.repeat(64);
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/db';
    process.env.POSTGRES_ADMIN_URL = 'postgresql://user:pass@localhost:5432/postgres';

    expect(() => getEnv()).toThrow(/BACKUP_TELEGRAM_BOT_TOKEN/);

    resetEnvCacheForTest();
    process.env.BACKUP_TELEGRAM_BOT_TOKEN = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11';
    delete process.env.BACKUP_TELEGRAM_CHAT_ID;
    expect(() => getEnv()).toThrow(/BACKUP_TELEGRAM_CHAT_ID/);
  });

  it('devrait accepter une configuration de production valide avec sauvegarde Telegram', () => {
    process.env.NODE_ENV = 'production';
    process.env.BACKUP_ENABLED = 'true';
    process.env.BACKUP_TELEGRAM_BOT_TOKEN = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11';
    process.env.BACKUP_TELEGRAM_CHAT_ID = '-1001234567890';
    process.env.POSTGRES_PASSWORD = 'ultra_safe_postgres_pass_2026';
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(64);
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);
    process.env.TOTP_ENCRYPTION_KEY = 'f'.repeat(64);
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/db';
    process.env.POSTGRES_ADMIN_URL = 'postgresql://user:pass@localhost:5432/postgres';
    process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD = 'SuperSecureBootstrapPassword2026!';

    const env = getEnv();
    expect(env.NODE_ENV).toBe('production');
    expect(env.BACKUP_ENABLED).toBe(true);
    expect(env.BACKUP_TELEGRAM_BOT_TOKEN).toBe('123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11');
  });
});
