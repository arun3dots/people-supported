import { ConflictException } from '@nestjs/common';
import type { AccessClient } from '../../../auth-access/integration/access-client';
import type {
  ManagedCognitoDirectory,
  ManagedDirectoryIdentity,
} from './managed-cognito-directory';

export type DirectoryAccess = Pick<
  AccessClient,
  'isEnrolled' | 'delegatesProvisioning' | 'operateDirectory'
>;

export type ProvisioningAccess = DirectoryAccess &
  Pick<AccessClient, 'completeStaff' | 'ensureDirectoryIdentity'>;

export async function ensureRemoteDirectory(
  directory: ManagedCognitoDirectory,
  identity: ManagedDirectoryIdentity,
  tenantId: string | undefined,
  fullName: string,
  access?: ProvisioningAccess,
) {
  if (access?.delegatesProvisioning()) {
    if (!tenantId || !(await access.isEnrolled(tenantId)))
      throw new ConflictException('Tenant is not enrolled in Auth & Access.');
    return access.ensureDirectoryIdentity({
      tenantId,
      productUserId: identity.id,
      email: identity.email,
      fullName,
      subject: identity.subject,
      providerUsername: identity.providerUsername,
    });
  }
  return directory.ensureIdentity(identity, fullName);
}

export interface OperateRemoteResult {
  ok: true;
  alreadyConfirmed?: boolean;
  globalDisableSkipped?: boolean;
}

export async function operateRemoteDirectory(
  directory: ManagedCognitoDirectory,
  identity: ManagedDirectoryIdentity,
  tenantId: string | null,
  operation: 'invite' | 'disable' | 'enable' | 'reset-password',
  access?: DirectoryAccess,
): Promise<OperateRemoteResult> {
  if (access?.delegatesProvisioning()) {
    if (!identity.providerUsername || !identity.subject)
      throw new ConflictException('Cognito identity is not linked.');
    if (!tenantId || !(await access.isEnrolled(tenantId)))
      throw new ConflictException('Tenant is not enrolled in Auth & Access.');
    return access.operateDirectory({
      tenantId,
      productUserId: identity.id,
      email: identity.email,
      subject: identity.subject,
      providerUsername: identity.providerUsername,
      operation,
    });
  }
  return directory.operate(identity, operation);
}
