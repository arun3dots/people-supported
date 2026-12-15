import { Injectable, UnauthorizedException } from '@nestjs/common';
import { prisma } from '@repo/db';
import {
  EMPTY_ROLE_PERMISSIONS,
  rolePermissionsSchema,
  type RolePermissions,
} from '@repo/schema';
import type { AuthenticatedUser } from '../common/interfaces/request.interface';

function coercePermissions(raw: unknown): RolePermissions {
  const parsed = rolePermissionsSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_ROLE_PERMISSIONS;
}

@Injectable()
export class AuthService {
  /**
   * Retrieves live profile, tenant, and permission data for the authenticated Cognito user,
   * enforcing security validation (soft-delete, account status, tenant status).
   */
  async getMe(currentUser: AuthenticatedUser) {
    if (!currentUser?.userId) {
      throw new UnauthorizedException('Authentication session is invalid');
    }

    if (!currentUser.tenantId) {
      const superAdminUser = await prisma.user.findFirst({
        where: { id: currentUser.userId, tenantId: null, deletedAt: null },
        select: {
          id: true,
          isActive: true,
          lockedUntil: true,
          profile: { select: { profilePhotoUrl: true } },
          role: { select: { name: true, permissions: true, deletedAt: true } },
        },
      });

      if (!superAdminUser) {
        throw new UnauthorizedException(
          'SuperAdmin account not found or has been deactivated',
        );
      }
      if (!superAdminUser.isActive) {
        throw new UnauthorizedException('Account has been deactivated');
      }
      if (
        superAdminUser.lockedUntil &&
        superAdminUser.lockedUntil > new Date()
      ) {
        throw new UnauthorizedException('Account is temporarily locked');
      }
      if (
        !superAdminUser.role ||
        superAdminUser.role.deletedAt ||
        superAdminUser.role.name !== 'SuperAdmin'
      ) {
        throw new UnauthorizedException(
          'SuperAdmin privileges are unavailable',
        );
      }

      return {
        ...currentUser,
        mfaVerified: currentUser.mfaVerified === true,
        mfaSetupRequired: false,
        roleName: superAdminUser.role.name,
        permissions: superAdminUser.role.permissions
          ? coercePermissions(superAdminUser.role.permissions)
          : (currentUser.permissions ?? EMPTY_ROLE_PERMISSIONS),
        subscriptionStatus: 'active',
        emailVerified: true,
        avatarUrl: superAdminUser.profile?.profilePhotoUrl ?? null,
        organizationName: null,
        organizationContactName: null,
      };
    }

    const [tenant, user] = await Promise.all([
      prisma.tenant.findFirst({
        where: { id: currentUser.tenantId, deletedAt: null },
        select: {
          status: true,
          subscriptionStatus: true,
          name: true,
          primaryContactName: true,
        },
      }),
      prisma.user.findFirst({
        where: {
          id: currentUser.userId,
          tenantId: currentUser.tenantId,
          deletedAt: null,
        },
        select: {
          isActive: true,
          lockedUntil: true,
          emailVerified: true,
          profile: { select: { profilePhotoUrl: true } },
          role: { select: { name: true, permissions: true, deletedAt: true } },
          branches: { select: { branchId: true } },
        },
      }),
    ]);

    if (!user) {
      throw new UnauthorizedException(
        'User account not found or has been deactivated',
      );
    }
    if (!user.isActive) {
      throw new UnauthorizedException('Account has been deactivated');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException('Account is temporarily locked');
    }
    if (!user.role || user.role.deletedAt) {
      throw new UnauthorizedException('User role is unavailable');
    }
    if (!tenant) {
      throw new UnauthorizedException(
        'Organization not found or has been deactivated',
      );
    }
    if (tenant.status === 'Suspended' || tenant.status === 'Inactive') {
      throw new UnauthorizedException(
        'Organization access is suspended or inactive',
      );
    }

    const subscriptionStatus = tenant.subscriptionStatus ?? 'active';
    const emailVerified = user.emailVerified ?? true;
    const roleName = user.role.name ?? currentUser.roleName;

    let paymentUrl: string | undefined;
    if (subscriptionStatus !== 'active') {
      const latest = await prisma.payment.findFirst({
        where: { tenantId: currentUser.tenantId, status: 'created' },
        orderBy: { createdAt: 'desc' },
        select: { shortUrl: true },
      });
      paymentUrl = latest?.shortUrl ?? undefined;
    }

    const liveBranchIds =
      user.branches?.map((b) => b.branchId) ?? currentUser.branchIds ?? [];
    let liveActiveBranchId = currentUser.activeBranchId;
    if (
      liveActiveBranchId &&
      liveBranchIds.length > 0 &&
      !liveBranchIds.includes(liveActiveBranchId)
    ) {
      liveActiveBranchId = liveBranchIds[0];
    }

    return {
      ...currentUser,
      mfaVerified: currentUser.mfaVerified === true,
      mfaSetupRequired: false,
      roleName,
      permissions:
        currentUser.permissions ??
        (user.role.permissions
          ? coercePermissions(user.role.permissions)
          : EMPTY_ROLE_PERMISSIONS),
      branchIds: liveBranchIds,
      activeBranchId: liveActiveBranchId,
      subscriptionStatus,
      paymentUrl,
      emailVerified,
      avatarUrl: user.profile?.profilePhotoUrl ?? null,
      organizationName: tenant.name ?? null,
      organizationContactName: tenant.primaryContactName ?? null,
    };
  }
}
