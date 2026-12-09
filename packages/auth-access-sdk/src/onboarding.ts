import type {
  AccessActor,
  AccessDirectoryEnsure,
  AccessDirectoryIdentity,
  AccessDirectoryOperate,
  AccessDirectoryOperateResult,
  AccessTenantBootstrapAdmin,
  AccessTenantBootstrapAdminResult,
  AccessTenantEnroll,
  AccessTenantEnrollResult,
} from "@repo/schema";
import type {
  OnboardTenantWithAdminInput,
  OnboardTenantWithAdminResult,
} from "./config";

export interface OnboardingSdkTarget {
  enrollTenant(input: AccessTenantEnroll): Promise<AccessTenantEnrollResult>;
  ensureDirectoryIdentity(
    input: AccessDirectoryEnsure,
  ): Promise<AccessDirectoryIdentity>;
  bootstrapTenantAdmin(
    tenantId: string,
    input: AccessTenantBootstrapAdmin,
  ): Promise<AccessTenantBootstrapAdminResult>;
  operateDirectory(
    input: AccessDirectoryOperate,
  ): Promise<AccessDirectoryOperateResult>;
  check(actor: AccessActor): Promise<unknown>;
}

export async function runOnboardTenantWithAdmin(
  sdk: OnboardingSdkTarget,
  input: OnboardTenantWithAdminInput,
): Promise<OnboardTenantWithAdminResult> {
  const tenant = await sdk.enrollTenant({
    tenantId: input.tenantId,
    roles: input.roles,
    users: [],
  });
  const identity = await sdk.ensureDirectoryIdentity({
    tenantId: input.tenantId,
    productUserId: input.productUserId,
    email: input.email,
    fullName: input.fullName,
    subject: input.subject ?? null,
    providerUsername: input.providerUsername ?? null,
  });
  const admin = await sdk.bootstrapTenantAdmin(input.tenantId, {
    subject: identity.subject,
    name: input.fullName,
    roleKey: input.roleKey,
  });
  const invited = input.sendInvite !== false;
  if (invited) {
    await sdk.operateDirectory({
      tenantId: input.tenantId,
      productUserId: input.productUserId,
      email: input.email,
      subject: identity.subject,
      providerUsername: identity.username,
      operation: "invite",
    });
  }
  return { tenant, identity, accessUserId: admin.userId, invited };
}
