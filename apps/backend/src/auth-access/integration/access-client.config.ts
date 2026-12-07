import {
  loadAuthAccessConfig,
  type AuthAccessEnrollmentMode,
} from '@repo/auth-access-sdk';

export type AccessEnrollmentMode = AuthAccessEnrollmentMode;

export function loadAccessClientConfig(env: NodeJS.ProcessEnv) {
  return loadAuthAccessConfig(env, {
    defaultProduct: 'supported-living',
    requireCognitoAuthFlag: true,
  });
}
