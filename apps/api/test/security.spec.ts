import { loadConfig } from '../src/config';

const good = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://app:Zq8vK2mXr7Lp@db.internal:5432/desloop',
  JWT_SECRET: 'q7Fz2nW9aLx4Tg8Vb3Kc6Hd1Ps5Ym0RjEu7Nt2QwXz9Bv4Ca',
  DATA_ENCRYPTION_KEY: 'Hk3Wd8Lp1Zt6Qn9Xv2Bm5Rc7Ys4Fg0JaEu8NtKwPz3',
  CORS_ORIGINS: 'https://app.desloop.com',
};

describe('production safety', () => {
  it('starts with good settings', () => { expect(() => loadConfig(good)).not.toThrow(); });
  it.each([
    ['a placeholder JWT secret', { JWT_SECRET: 'change-me-change-me-change-me-change-me-change-me' }],
    ['a short JWT secret', { JWT_SECRET: 'abc123XYZ456abc123XYZ456abc123XYZ456' }],
    ['no separate encryption key', { DATA_ENCRYPTION_KEY: undefined }],
    ['the encryption key equal to the JWT secret', { DATA_ENCRYPTION_KEY: good.JWT_SECRET }],
    ['open CORS', { CORS_ORIGINS: '*' }],
    ['plain http CORS', { CORS_ORIGINS: 'http://app.desloop.com' }],
    ['no CORS origins', { CORS_ORIGINS: '' }],
    ['rate limits switched off', { THROTTLE_DISABLED: 'true' }],
    ['a default database password', { DATABASE_URL: 'postgres://postgres@localhost:5432/desloop' }],
  ])('refuses %s', (_n, patch) => {
    expect(() => loadConfig({ ...good, ...patch } as NodeJS.ProcessEnv)).toThrow(/Unsafe production settings/);
  });
  it('does not get in the way outside production', () => {
    expect(() => loadConfig({ ...good, NODE_ENV: 'development', JWT_SECRET: 'x'.repeat(40), CORS_ORIGINS: '' })).not.toThrow();
  });
});
