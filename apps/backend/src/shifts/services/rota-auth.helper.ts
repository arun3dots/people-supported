import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { prisma } from '@repo/db';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';
import type { AccessClient } from '../../auth-access/integration/access-client';

export type RotaPermissionAction =
  | 'read'
  | 'write'
  | 'publish'
  | 'delete'
  | 'overrideCompliance'
  | 'manageRequests'
  | 'manageAgency'
  | 'managePolicy';

export type RotaPermissionKey = `rota.${RotaPermissionAction}`;

function readNestedPerm(
  perms: Record<string, unknown> | undefined,
  key: string,
): boolean {
  if (!perms) return false;
  const segments = key.split('.');
  let current: unknown = perms;
  for (const seg of segments) {
    if (current === null || typeof current !== 'object') return false;
    current = (current as Record<string, unknown>)[seg];
    if (current === undefined) return false;
  }
  return current === true;
}

/**
 * Evaluates a `rota.*` permission consistently with PermissionsGuard:
 * central apps/auth-access first (when enrolled), then JWT permissions,
 * then live DB Role.permissions fallback.
 */
export async function hasRotaPermission(
  user: AuthenticatedUser | undefined,
  permission: RotaPermissionKey,
  accessClient?: AccessClient,
): Promise<boolean> {
  if (!user) return false;

  if (
    accessClient &&
    user.tenantId &&
    (await accessClient.isEnrolled(user.tenantId))
  ) {
    return accessClient.allows(user, [permission]);
  }

  if (
    readNestedPerm(
      user.permissions as unknown as Record<string, unknown> | undefined,
      permission,
    )
  ) {
    return true;
  }

  if (user.userId && prisma.user?.findUnique) {
    const dbUser = await prisma.user.findUnique({
      where: { id: user.userId },
      select: { role: { select: { permissions: true } } },
    });
    if (
      readNestedPerm(
        dbUser?.role?.permissions as Record<string, unknown> | undefined,
        permission,
      )
    ) {
      return true;
    }
  }

  return false;
}

export async function assertRotaPermission(
  user: AuthenticatedUser | undefined,
  permission: RotaPermissionKey,
  accessClient?: AccessClient,
  customMessage?: string,
): Promise<void> {
  const allowed = await hasRotaPermission(user, permission, accessClient);
  if (!allowed) {
    throw new ForbiddenException(
      customMessage ?? `Missing permission: ${permission}`,
    );
  }
}

export async function verifyBranchInTenant(
  tenantId: string,
  branchId: string,
): Promise<{
  id: string;
  tenantId: string;
  name: string;
  careSetting: string | null;
  latitude: number | null;
  longitude: number | null;
  geofenceRadiusMeters: number | null;
}> {
  const branch = await prisma.branch.findFirst({
    where: { id: branchId, tenantId, deletedAt: null },
    select: {
      id: true,
      tenantId: true,
      name: true,
      careSetting: true,
      latitude: true,
      longitude: true,
      geofenceRadiusMeters: true,
    },
  });
  if (!branch) {
    throw new NotFoundException('Branch not found for this tenant');
  }
  return branch;
}

/** Computes great-circle distance in meters between two WGS84 coordinates. */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}
