import { createRequire } from "node:module";
import { parseArgs } from "node:util";
import {
  deriveBranchCareSetting,
  deriveShiftCategory,
  extractNmcPinFromCert,
  mapAssignmentRoleToOperational,
  resolveEffectiveSettingForShift,
} from "./backfill-rota-helpers";
import {
  backfillCommissionedBudgets,
  backfillHandovers,
  backfillLegacyLeaves,
  backfillRoleRotaPermissions,
  type BackfillStats,
} from "./backfill-rota-steps";

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      help: { type: "boolean", short: "h" },
    },
  });

  if (values.help) {
    console.log(
      "Idempotent Rota Multi-Setting Backfill Script (Main Postgres DB).\n" +
        "Usage: pnpm --filter @repo/db exec tsx prisma/scripts/backfill-rota-data.ts [--dry-run]\n" +
        "Safe to run multiple times; never overwrites non-null migrated fields.",
    );
    return;
  }

  if (!process.env.DATABASE_URL?.trim()) {
    throw new Error("Export DATABASE_URL before running backfill-rota-data.ts.");
  }

  const dryRun = Boolean(values["dry-run"]);
  const { rawPrisma } = createRequire(__filename)(
    "../../src",
  ) as typeof import("../../src");

  const stats: BackfillStats = {
    dryRun,
    branchesCareSettingUpdated: 0,
    branchPoliciesCreated: 0,
    nmcPinsBackfilled: 0,
    shiftsUpdated: 0,
    shiftSlotsCreated: 0,
    assignmentsLinked: 0,
    leaveRequestsMigrated: 0,
    handoversCopied: 0,
    handoversSkippedNoAuthor: 0,
    schemeBudgetsSeeded: 0,
    residentBudgetsSeeded: 0,
    rolesPermissionsUpdated: 0,
  };

  try {
    // 1. Seed Branch.careSetting from Tenant.careHomeType & create default BranchRotaPolicy
    const branches = await rawPrisma.branch.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        tenantId: true,
        careSetting: true,
        tenant: { select: { careHomeType: true } },
        rotaPolicy: { select: { id: true } },
      },
    });
    const branchSettingMap = new Map<string, string>();
    for (const branch of branches) {
      const effectiveSetting =
        branch.careSetting ?? deriveBranchCareSetting(branch.tenant.careHomeType);
      branchSettingMap.set(branch.id, effectiveSetting);

      if (!branch.careSetting) {
        stats.branchesCareSettingUpdated++;
        if (!dryRun) {
          await rawPrisma.branch.update({
            where: { id: branch.id },
            data: { careSetting: effectiveSetting },
          });
        }
      }
      if (!branch.rotaPolicy) {
        stats.branchPoliciesCreated++;
        if (!dryRun) {
          await rawPrisma.branchRotaPolicy.upsert({
            where: { branchId: branch.id },
            update: {},
            create: { tenantId: branch.tenantId, branchId: branch.id },
          });
        }
      }
    }

    // 2. Extract UK 8-char NMC PINs from StaffCertification (name + skills) into UserProfile
    const nmcCerts = await rawPrisma.staffCertification.findMany({
      orderBy: { expiryDate: "desc" },
      select: { userId: true, name: true, skills: true, expiryDate: true },
    });
    const seenNmcUsers = new Set<string>();
    for (const cert of nmcCerts) {
      if (seenNmcUsers.has(cert.userId)) continue;
      const pin = extractNmcPinFromCert(cert.name, cert.skills);
      if (!pin) continue;
      seenNmcUsers.add(cert.userId);
      const profile = await rawPrisma.userProfile.findUnique({
        where: { userId: cert.userId },
        select: { id: true, nmcPin: true },
      });
      if (profile?.nmcPin) continue;
      stats.nmcPinsBackfilled++;
      if (!dryRun) {
        await rawPrisma.userProfile.upsert({
          where: { userId: cert.userId },
          update: { nmcPin: pin, nmcPinExpiry: cert.expiryDate },
          create: { userId: cert.userId, nmcPin: pin, nmcPinExpiry: cert.expiryDate },
        });
      }
    }

    // 3. Backfill Shift categories, ShiftRoleSlot rows, and link ShiftAssignment.slotId
    const shifts = await rawPrisma.shift.findMany({
      include: {
        wing: { select: { careSettingOverride: true } },
        assignments: { orderBy: { createdAt: "asc" } },
        slots: { select: { id: true } },
      },
    });
    for (const shift of shifts) {
      const branchSetting = branchSettingMap.get(shift.branchId) ?? "SupportedLiving";
      const effectiveSetting = resolveEffectiveSettingForShift(
        branchSetting,
        shift.wing?.careSettingOverride,
      );
      const isLegacyUnclassified =
        shift.shiftCategory === "SharedCore" &&
        (Boolean(shift.careType?.trim()) || shift.slots.length === 0);
      const derived = deriveShiftCategory(shift.careType, effectiveSetting);
      const targetCategory = isLegacyUnclassified
        ? derived.shiftCategory
        : shift.shiftCategory;
      const targetIsSleepIn =
        targetCategory === "SleepIn" ? true : isLegacyUnclassified ? derived.isSleepIn : shift.isSleepIn;
      const activeAssignments = shift.assignments.filter((a) => !a.deletedAt);
      const derivedHeadcount = Math.max(
        shift.requiredHeadcount,
        targetCategory === "TwoToOne" ? 2 : 1,
        activeAssignments.length,
      );
      const derivedResidents = Array.from(
        new Set([
          ...shift.targetResidentIds,
          ...activeAssignments.flatMap((a) => a.assignedResidentIds),
        ]),
      );

      if (
        shift.shiftCategory !== targetCategory ||
        shift.isSleepIn !== targetIsSleepIn ||
        shift.requiredHeadcount !== derivedHeadcount ||
        derivedResidents.length !== shift.targetResidentIds.length
      ) {
        stats.shiftsUpdated++;
        if (!dryRun) {
          await rawPrisma.shift.update({
            where: { id: shift.id },
            data: {
              shiftCategory: targetCategory,
              isSleepIn: targetIsSleepIn,
              requiredHeadcount: derivedHeadcount,
              targetResidentIds: derivedResidents,
            },
          });
        }
      }

      let nextSlotIndex = shift.slots.length + 1;
      for (const assignment of shift.assignments) {
        const mapped = mapAssignmentRoleToOperational(assignment.role, effectiveSetting);
        if (!assignment.slotId) {
          stats.shiftSlotsCreated++;
          stats.assignmentsLinked++;
          if (!dryRun) {
            const slot = await rawPrisma.shiftRoleSlot.create({
              data: {
                tenantId: shift.tenantId,
                branchId: shift.branchId,
                shiftId: shift.id,
                operationalRole: mapped.operationalRole,
                slotIndex: nextSlotIndex++,
                slotStatus:
                  shift.status === "Cancelled" || assignment.deletedAt
                    ? "Cancelled"
                    : "Assigned",
                isNurseInCharge: mapped.isNurseInCharge,
                isShiftLeader: mapped.isShiftLeader,
                requiresNmcPin: mapped.requiresNmcPin,
                assignedUserId: assignment.userId,
                assignedResidentIds: assignment.assignedResidentIds,
                assignedRoomIds: assignment.assignedRoomIds,
                overrideReason: assignment.overrideReason,
                flagCompliance: assignment.flagCompliance,
                deletedAt: assignment.deletedAt,
                deletedById: assignment.deletedById,
                createdById: assignment.createdById,
                updatedById: assignment.updatedById,
              },
            });
            await rawPrisma.shiftAssignment.update({
              where: { id: assignment.id },
              data: {
                tenantId: shift.tenantId,
                branchId: shift.branchId,
                slotId: slot.id,
                operationalRole: mapped.operationalRole,
              },
            });
          }
        } else if (!assignment.tenantId || !assignment.branchId || !assignment.operationalRole) {
          stats.assignmentsLinked++;
          if (!dryRun) {
            await rawPrisma.shiftAssignment.update({
              where: { id: assignment.id },
              data: {
                tenantId: assignment.tenantId ?? shift.tenantId,
                branchId: assignment.branchId ?? shift.branchId,
                operationalRole: assignment.operationalRole ?? mapped.operationalRole,
              },
            });
          }
        }
      }

      if (
        !shift.deletedAt &&
        shift.status !== "Cancelled" &&
        shift.assignments.length === 0 &&
        shift.slots.length === 0
      ) {
        const defaultRole = mapAssignmentRoleToOperational(null, effectiveSetting);
        for (let idx = 1; idx <= derivedHeadcount; idx++) {
          stats.shiftSlotsCreated++;
          if (!dryRun) {
            await rawPrisma.shiftRoleSlot.create({
              data: {
                tenantId: shift.tenantId,
                branchId: shift.branchId,
                shiftId: shift.id,
                operationalRole: defaultRole.operationalRole,
                slotIndex: idx,
                slotStatus: "Open",
                assignedResidentIds: derivedResidents,
              },
            });
          }
        }
      }
    }

    // 4-7. Migrate legacy Leaves, copy Handovers, seed CommissionedHoursBudgets, and backfill Role.permissions.rota
    await backfillLegacyLeaves(rawPrisma, stats, dryRun);
    await backfillHandovers(rawPrisma, stats, dryRun);
    await backfillCommissionedBudgets(rawPrisma, stats, dryRun);
    await backfillRoleRotaPermissions(rawPrisma, stats, dryRun);

    console.log("=== Rota Main-DB Backfill Summary ===");
    console.log(JSON.stringify(stats, null, 2));
  } finally {
    await rawPrisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Rota backfill failed.");
  process.exitCode = 1;
});
