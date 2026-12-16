import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/infrastructure/config/env.js';
import { resolveSsl } from '../../src/infrastructure/db/client.js';

describe('database TLS', () => {
  it('encrypts every non-local connection by default', () => {
    expect(resolveSsl('postgresql://u:p@aws-0-eu-central-1.pooler.supabase.com:5432/postgres')).toBe('require');
  });
  it('stays plain for a local dev database', () => {
    expect(resolveSsl('postgres://postgres@localhost:5432/postgres')).toBe(false);
  });
  it('verify-full needs a CA bundle', () => {
    expect(() => resolveSsl('postgres://x@db.example.com/postgres', 'verify-full')).toThrow(/DB_SSL_CA_PATH/);
  });
});

describe('environment validation', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@db.example.com:5432/postgres',
    SUPABASE_URL: 'https://abc.supabase.co',
    SUPABASE_ANON_KEY: 'anon-key-anon-key-anon-key',
  };
  it('refuses unencrypted database connections in production', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', DB_SSL: 'disable' })).toThrow(/DB_SSL/);
  });
  it('fails fast with a readable list of problems', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
  });
});
