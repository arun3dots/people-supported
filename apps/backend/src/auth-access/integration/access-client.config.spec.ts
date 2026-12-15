import { randomBytes, randomUUID } from 'node:crypto';
import { loadAccessClientConfig } from './access-client.config';

const validToken = () => randomBytes(32).toString('base64url');
const validTenant = randomUUID();

function baseEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'production',
    COGNITO_AUTH_ENABLED: 'true',
    AUTH_ACCESS_URL: 'https://auth.cantracare.example/',
    AUTH_ACCESS_SERVICE_TOKEN: validToken(),
    AUTH_ACCESS_PRODUCT: 'care-home',
    ...extra,
  };
}

describe('loadAccessClientConfig', () => {
  it('returns undefined when neither tenant IDs nor dynamic/all mode are set', () => {
    expect(loadAccessClientConfig({ NODE_ENV: 'production' })).toBeUndefined();
  });

  it('loads allowlist mode with explicit tenant UUIDs', () => {
    const config = loadAccessClientConfig(
      baseEnv({ AUTH_ACCESS_TENANT_IDS: validTenant }),
    );
    expect(config).toMatchObject({
      mode: 'allowlist',
      product: 'care-home',
      autoSyncProduct: false,
      tenantCacheTtlMs: 30_000,
    });
    expect(config?.tenants.has(validTenant.toLowerCase())).toBe(true);
  });

  it('loads all and dynamic modes without AUTH_ACCESS_TENANT_IDS', () => {
    const allConfig = loadAccessClientConfig(
      baseEnv({
        AUTH_ACCESS_ENROLLMENT_MODE: 'all',
        AUTH_ACCESS_AUTO_SYNC_PRODUCT: 'true',
      }),
    );
    expect(allConfig?.mode).toBe('all');
    expect(allConfig?.autoSyncProduct).toBe(true);
    expect(allConfig?.tenants.size).toBe(0);

    const dynamicConfig = loadAccessClientConfig(
      baseEnv({
        AUTH_ACCESS_ENROLLMENT_MODE: 'dynamic',
        AUTH_ACCESS_TENANT_CACHE_TTL_MS: '5000',
      }),
    );
    expect(dynamicConfig?.mode).toBe('dynamic');
    expect(dynamicConfig?.tenantCacheTtlMs).toBe(5_000);
  });

  it('rejects invalid combinations and malformed values', () => {
    expect(() =>
      loadAccessClientConfig(
        baseEnv({
          AUTH_ACCESS_ENROLLMENT_MODE: 'all',
          AUTH_ACCESS_TENANT_IDS: validTenant,
        }),
      ),
    ).toThrow(/cannot be combined/i);

    expect(() =>
      loadAccessClientConfig(
        baseEnv({
          AUTH_ACCESS_ENROLLMENT_MODE: 'dynamic',
          AUTH_ACCESS_TENANT_IDS: validTenant,
        }),
      ),
    ).toThrow(/cannot be combined/i);

    expect(() =>
      loadAccessClientConfig(
        baseEnv({ AUTH_ACCESS_ENROLLMENT_MODE: 'allowlist' }),
      ),
    ).toThrow(/requires AUTH_ACCESS_TENANT_IDS/i);

    expect(() =>
      loadAccessClientConfig(
        baseEnv({ AUTH_ACCESS_ENROLLMENT_MODE: 'custom' }),
      ),
    ).toThrow(/Invalid AUTH_ACCESS_ENROLLMENT_MODE/);

    expect(() =>
      loadAccessClientConfig(
        baseEnv({ AUTH_ACCESS_AUTO_SYNC_PRODUCT: 'true' }),
      ),
    ).toThrow(/requires Auth & Access configuration/i);
  });
});
