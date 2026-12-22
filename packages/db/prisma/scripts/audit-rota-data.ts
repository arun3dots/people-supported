import { createRequire } from "node:module";
import { parseArgs } from "node:util";

const NMC_PIN_REGEX = /\b\d{2}[A-Z]\d{4}[A-Z]\b/;
const UK_TIMEZONE = "Europe/London";

interface CountEntry {
  value: string;
  count: number;
}

interface SubDayLeaveFlag {
  id: string;
  userId: string;
  status: string;
  startTime: string;
  endTime: string;
  durationHours: number;
}

interface AccessAuditClient {
  accessProduct: {
    findMany(args: {
      select: { key: true; permissions: true };
    }): Promise<Array<{ key: string; permissions: string[] }>>;
  };
  accessTenant: {
    count(args: { where: { productKey: string } }): Promise<number>;
  };
  accessRole: {
    findMany(args: {
      where: { productKey: string };
      select: { key: true; permissions: true };
    }): Promise<Array<{ key: string; permissions: string[] }>>;
  };
  $disconnect(): Promise<void>;
}

function toCountEntries(counts: Map<string, number>): CountEntry[] {
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([value, count]) => ({ value, count }));
}

function increment(map: Map<string, number>, raw: string | null | undefined): void {
  const key = raw === null || raw === undefined ? "<NULL>" : raw === "" ? "<EMPTY>" : raw;
  map.set(key, (map.get(key) ?? 0) + 1);
}

function isFullDayBoundary(startTime: Date, endTime: Date, timeZone: string): boolean {
  const fmt = (d: Date) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(d);
  const startHHmm = fmt(startTime);
  const endHHmm = fmt(endTime);
  return startHHmm === "00:00" && (endHHmm === "00:00" || endHHmm === "23:59");
}

function isLikelySubDayLeave(startTime: Date, endTime: Date): boolean {
  const durationHours = (endTime.getTime() - startTime.getTime()) / 3_600_000;
  if (durationHours <= 0) return true;
  if (
    durationHours >= 22.5 &&
    (isFullDayBoundary(startTime, endTime, UK_TIMEZONE) ||
      isFullDayBoundary(startTime, endTime, "UTC"))
  ) {
    return false;
  }
  return true;
}

async function auditAuthAccessDatabase(authAccessUrl: string): Promise<Record<string, unknown>> {
  const req = createRequire(__filename);
  const accessDbModule = req("../../../../apps/auth-access/src/access-db") as {
    createAccessDatabase: (url: string) => AccessAuditClient;
  };
  const accessDb = accessDbModule.createAccessDatabase(authAccessUrl);
  try {
    const [products, enrolledTenants, roles] = await Promise.all([
      accessDb.accessProduct.findMany({ select: { key: true, permissions: true } }),
      accessDb.accessTenant.count({ where: { productKey: "supported-living" } }),
      accessDb.accessRole.findMany({
        where: { productKey: "supported-living" },
        select: { key: true, permissions: true },
      }),
    ]);
    const roleKeyCounts = new Map<string, number>();
    let rolesWithRota = 0;
    for (const role of roles) {
      increment(roleKeyCounts, role.key);
      if (role.permissions.some((p) => p.startsWith("rota."))) rolesWithRota++;
    }
    return {
      configured: true,
      products: products.map((p) => ({
        key: p.key,
        permissionCount: p.permissions.length,
        hasRotaPermissions: p.permissions.some((perm) => perm.startsWith("rota.")),
      })),
      supportedLivingEnrolledTenants: enrolledTenants,
      supportedLivingRoleCount: roles.length,
      supportedLivingRolesWithRotaPermissions: rolesWithRota,
      supportedLivingRolesByKey: toCountEntries(roleKeyCounts),
    };
  } finally {
    await accessDb.$disconnect();
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h" },
    },
  });

  if (values.help) {
    console.log(
      "Read-only pre-migration Rota data audit.\n" +
        "Usage: pnpm --filter @repo/db exec tsx prisma/scripts/audit-rota-data.ts [--json]\n" +
        "Requires DATABASE_URL. Optionally inspects AUTH_ACCESS_DATABASE_URL when configured.",
    );
    return;
  }

  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error("Export DATABASE_URL before running the read-only rota audit.");
  }

  const { rawPrisma, Prisma } = createRequire(__filename)(
    "../../src",
  ) as typeof import("../../src");

  try {
    const [
      tenants,
      shifts,
      assignments,
      dbsChecks,
      certifications,
      shiftRequests,
      leaveRequests,
      handovers,
      schemesWithCommissioned,
      residentsWithSlDetails,
    ] = await Promise.all([
      rawPrisma.tenant.findMany({ select: { careHomeType: true, deletedAt: true } }),
      rawPrisma.shift.findMany({ select: { careType: true, status: true, deletedAt: true } }),
      rawPrisma.shiftAssignment.findMany({ select: { role: true, deletedAt: true } }),
      rawPrisma.dbsCheck.findMany({ select: { status: true, type: true } }),
      rawPrisma.staffCertification.findMany({
        select: { userId: true, name: true, skills: true, status: true, expiryDate: true },
      }),
      rawPrisma.shiftRequest.findMany({
        select: { id: true, userId: true, type: true, status: true, startTime: true, endTime: true },
      }),
      rawPrisma.leaveRequest.findMany({ select: { status: true } }),
      rawPrisma.handover.findMany({ select: { shiftId: true, deletedAt: true } }),
      rawPrisma.scheme.count({ where: { commissionedHours: { not: null }, deletedAt: null } }),
      rawPrisma.resident.count({
        where: { deletedAt: null, NOT: { supportedLivingDetails: { equals: Prisma.AnyNull } } },
      }),
    ]);

    const tenantCareHomeTypes = new Map<string, number>();
    for (const t of tenants) {
      if (!t.deletedAt) increment(tenantCareHomeTypes, t.careHomeType);
    }

    const shiftCareTypes = new Map<string, number>();
    const shiftStatuses = new Map<string, number>();
    let activeShifts = 0;
    for (const s of shifts) {
      if (s.deletedAt) continue;
      activeShifts++;
      increment(shiftCareTypes, s.careType);
      increment(shiftStatuses, s.status);
    }

    const assignmentRoles = new Map<string, number>();
    let activeAssignments = 0;
    for (const a of assignments) {
      if (a.deletedAt) continue;
      activeAssignments++;
      increment(assignmentRoles, a.role);
    }

    const dbsStatuses = new Map<string, number>();
    const dbsTypes = new Map<string, number>();
    for (const d of dbsChecks) {
      increment(dbsStatuses, d.status);
      increment(dbsTypes, d.type);
    }

    const certStatuses = new Map<string, number>();
    const nmcMatchUsers = new Set<string>();
    let nmcMatchRows = 0;
    let nmcNameWithoutPinRows = 0;
    for (const c of certifications) {
      increment(certStatuses, c.status);
      const searchable = `${c.name} ${c.skills.join(" ")}`.toUpperCase();
      if (NMC_PIN_REGEX.test(searchable)) {
        nmcMatchRows++;
        nmcMatchUsers.add(c.userId);
      } else if (/nmc/i.test(searchable)) {
        nmcNameWithoutPinRows++;
      }
    }

    const shiftReqByTypeStatus = new Map<string, number>();
    const subDayLeaveRows: SubDayLeaveFlag[] = [];
    for (const r of shiftRequests) {
      increment(shiftReqByTypeStatus, `${r.type}:${r.status}`);
      if (r.type === "Leave" && isLikelySubDayLeave(r.startTime, r.endTime)) {
        subDayLeaveRows.push({
          id: r.id,
          userId: r.userId,
          status: r.status,
          startTime: r.startTime.toISOString(),
          endTime: r.endTime.toISOString(),
          durationHours:
            Math.round(((r.endTime.getTime() - r.startTime.getTime()) / 3_600_000) * 100) / 100,
        });
      }
    }

    const leaveReqStatuses = new Map<string, number>();
    for (const lr of leaveRequests) increment(leaveReqStatuses, lr.status);

    const activeHandovers = handovers.filter((h) => !h.deletedAt);
    const distinctHandoverShifts = new Set(activeHandovers.map((h) => h.shiftId)).size;

    let authAccessReport: Record<string, unknown> = { configured: false };
    const authAccessUrl = process.env.AUTH_ACCESS_DATABASE_URL?.trim();
    if (authAccessUrl) {
      try {
        authAccessReport = await auditAuthAccessDatabase(authAccessUrl);
      } catch (error: unknown) {
        authAccessReport = {
          configured: true,
          error: error instanceof Error ? error.message : "Unable to inspect auth-access DB",
        };
      }
    }

    const report = {
      generatedAt: new Date().toISOString(),
      readOnly: true,
      tenants: {
        activeCount: tenants.filter((t) => !t.deletedAt).length,
        careHomeTypes: toCountEntries(tenantCareHomeTypes),
      },
      shifts: {
        totalCount: shifts.length,
        activeCount: activeShifts,
        careTypes: toCountEntries(shiftCareTypes),
        statuses: toCountEntries(shiftStatuses),
      },
      shiftAssignments: {
        totalCount: assignments.length,
        activeCount: activeAssignments,
        roles: toCountEntries(assignmentRoles),
      },
      dbsChecks: {
        totalCount: dbsChecks.length,
        statuses: toCountEntries(dbsStatuses),
        types: toCountEntries(dbsTypes),
      },
      staffCertifications: {
        totalCount: certifications.length,
        statuses: toCountEntries(certStatuses),
        nmcRegexMatchRows: nmcMatchRows,
        nmcRegexDistinctUsers: nmcMatchUsers.size,
        nmcMentionWithoutPinRows: nmcNameWithoutPinRows,
      },
      shiftRequests: {
        totalCount: shiftRequests.length,
        byTypeAndStatus: toCountEntries(shiftReqByTypeStatus),
        subDayLeaveCount: subDayLeaveRows.length,
        subDayLeaveSamples: subDayLeaveRows.slice(0, 20),
      },
      leaveRequests: {
        totalCount: leaveRequests.length,
        statuses: toCountEntries(leaveReqStatuses),
      },
      handovers: {
        totalCount: handovers.length,
        activeCount: activeHandovers.length,
        distinctActiveShiftIds: distinctHandoverShifts,
      },
      supportedLivingBudgetsPreview: {
        schemesWithCommissionedHours: schemesWithCommissioned,
        residentsWithSupportedLivingDetails: residentsWithSlDetails,
      },
      authAccess: authAccessReport,
    };

    if (!values.json) {
      console.log("=== Rota Pre-Migration Read-Only Data Audit ===");
    }
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await rawPrisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Rota audit failed.");
  process.exitCode = 1;
});
