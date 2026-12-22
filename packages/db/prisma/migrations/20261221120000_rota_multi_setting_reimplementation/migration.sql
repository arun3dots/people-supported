-- AlterTable
ALTER TABLE "Branch" ADD COLUMN     "careSetting" TEXT,
ADD COLUMN     "geofenceRadiusMeters" INTEGER,
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Wing" ADD COLUMN     "careSettingOverride" TEXT,
ADD COLUMN     "geofenceRadiusMeters" INTEGER,
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "UserProfile" ADD COLUMN     "defaultOperationalRole" TEXT,
ADD COLUMN     "isBankStaff" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isDriver" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "nmcPin" TEXT,
ADD COLUMN     "nmcPinExpiry" TIMESTAMP(3),
ADD COLUMN     "nmcRevalidationDate" TIMESTAMP(3),
ADD COLUMN     "wtrOptOut" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "wtrOptOutSignedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "RightToWorkCheck" ADD COLUMN     "maxHoursPerWeek" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Shift" ADD COLUMN     "breakDurationMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "cancellationReason" TEXT,
ADD COLUMN     "isBreakPaid" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isSleepIn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "patternId" TEXT,
ADD COLUMN     "requiredHeadcount" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "roomId" TEXT,
ADD COLUMN     "rotaPeriodId" TEXT,
ADD COLUMN     "schemeId" TEXT,
ADD COLUMN     "shiftBand" TEXT,
ADD COLUMN     "shiftCategory" TEXT NOT NULL DEFAULT 'SharedCore',
ADD COLUMN     "targetResidentIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "ShiftAssignment" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "complianceSnapshot" JSONB,
ADD COLUMN     "operationalRole" TEXT,
ADD COLUMN     "overrideById" TEXT,
ADD COLUMN     "slotId" TEXT,
ADD COLUMN     "tenantId" TEXT;

-- AlterTable
ALTER TABLE "StaffShiftLog" ADD COLUMN     "adjustedAt" TIMESTAMP(3),
ADD COLUMN     "adjustedBreakMinutes" INTEGER,
ADD COLUMN     "adjustedById" TEXT,
ADD COLUMN     "adjustedEndTime" TIMESTAMP(3),
ADD COLUMN     "adjustedStartTime" TIMESTAMP(3),
ADD COLUMN     "adjustmentReason" TEXT,
ADD COLUMN     "attendanceStatus" TEXT NOT NULL DEFAULT 'Pending',
ADD COLUMN     "clockInAccuracyMeters" DOUBLE PRECISION,
ADD COLUMN     "clockInGeofenceStatus" TEXT,
ADD COLUMN     "clockInLat" DOUBLE PRECISION,
ADD COLUMN     "clockInLng" DOUBLE PRECISION,
ADD COLUMN     "clockOutLat" DOUBLE PRECISION,
ADD COLUMN     "clockOutLng" DOUBLE PRECISION,
ADD COLUMN     "disturbedSleepMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "disturbedSleepNotes" TEXT,
ADD COLUMN     "slotId" TEXT;

-- AlterTable
ALTER TABLE "LeaveRequest" ADD COLUMN     "branchId" TEXT,
ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedById" TEXT,
ADD COLUMN     "endTime" TIMESTAMP(3),
ADD COLUMN     "isPartialDay" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "legacyShiftRequestId" TEXT,
ADD COLUMN     "startTime" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "BranchRotaPolicy" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "earlyClockInMinutes" INTEGER NOT NULL DEFAULT 15,
    "lateClockInGraceMinutes" INTEGER NOT NULL DEFAULT 30,
    "requireGeofence" BOOLEAN NOT NULL DEFAULT false,
    "allowManagerSelfAssign" BOOLEAN NOT NULL DEFAULT true,
    "defaultBreakMinutes" INTEGER NOT NULL DEFAULT 30,
    "breaksPaid" BOOLEAN NOT NULL DEFAULT false,
    "ruleOverrides" JSONB,
    "customOperationalRoles" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "BranchRotaPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RotaPeriod" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "weekStartDate" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Draft',
    "publishedAt" TIMESTAMP(3),
    "publishedById" TEXT,
    "lockedAt" TIMESTAMP(3),
    "lockedById" TEXT,
    "unlockReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "RotaPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SafeStaffingRule" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "schemeId" TEXT,
    "wingId" TEXT,
    "residentId" TEXT,
    "name" TEXT NOT NULL,
    "dayOfWeek" INTEGER,
    "shiftBand" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "shiftCategory" TEXT NOT NULL,
    "minStaffCount" INTEGER NOT NULL,
    "roleRequirements" JSONB NOT NULL,
    "weeklyCommissionedHours" DOUBLE PRECISION,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "SafeStaffingRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RotaPattern" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "cycleWeeks" INTEGER NOT NULL DEFAULT 1,
    "wingId" TEXT,
    "schemeId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "RotaPattern_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RotaPatternSlot" (
    "id" TEXT NOT NULL,
    "patternId" TEXT NOT NULL,
    "weekIndex" INTEGER NOT NULL DEFAULT 0,
    "dayOfWeek" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "shiftTypeId" TEXT,
    "shiftCategory" TEXT NOT NULL DEFAULT 'SharedCore',
    "wingId" TEXT,
    "schemeId" TEXT,
    "residentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "operationalRole" TEXT NOT NULL,
    "requiredCount" INTEGER NOT NULL DEFAULT 1,
    "defaultUserId" TEXT,
    "isNurseInCharge" BOOLEAN NOT NULL DEFAULT false,
    "isShiftLeader" BOOLEAN NOT NULL DEFAULT false,
    "requiresNmcPin" BOOLEAN NOT NULL DEFAULT false,
    "requiresMedsCompetent" BOOLEAN NOT NULL DEFAULT false,
    "breakMinutes" INTEGER NOT NULL DEFAULT 0,
    "isBreakPaid" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RotaPatternSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftRoleSlot" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "operationalRole" TEXT NOT NULL,
    "slotIndex" INTEGER NOT NULL DEFAULT 1,
    "slotStatus" TEXT NOT NULL DEFAULT 'Open',
    "isNurseInCharge" BOOLEAN NOT NULL DEFAULT false,
    "isShiftLeader" BOOLEAN NOT NULL DEFAULT false,
    "isSupernumerary" BOOLEAN NOT NULL DEFAULT false,
    "requiresNmcPin" BOOLEAN NOT NULL DEFAULT false,
    "requiresMedsCompetent" BOOLEAN NOT NULL DEFAULT false,
    "assignedUserId" TEXT,
    "agencyBookingId" TEXT,
    "assignedResidentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "assignedRoomIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "complianceSnapshot" JSONB,
    "overrideReason" TEXT,
    "overrideById" TEXT,
    "flagCompliance" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "ShiftRoleSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpenShiftOffer" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "targetUserId" TEXT,
    "channel" TEXT NOT NULL DEFAULT 'InternalPool',
    "status" TEXT NOT NULL DEFAULT 'Open',
    "claimedById" TEXT,
    "claimedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "OpenShiftOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyBooking" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "agencyName" TEXT NOT NULL,
    "workerName" TEXT NOT NULL,
    "workerPhone" TEXT,
    "operationalRole" TEXT NOT NULL,
    "nmcPin" TEXT,
    "dbsVerified" BOOLEAN NOT NULL DEFAULT false,
    "rtwVerified" BOOLEAN NOT NULL DEFAULT false,
    "complianceNotes" TEXT,
    "hourlyRate" DOUBLE PRECISION,
    "estimatedCost" DOUBLE PRECISION,
    "bookingRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'Confirmed',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "AgencyBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffAvailability" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "dayOfWeek" INTEGER,
    "specificDate" TIMESTAMP(3),
    "startTime" TEXT,
    "endTime" TEXT,
    "preference" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "StaffAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftSwapRequest" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "requesterUserId" TEXT NOT NULL,
    "requesterSlotId" TEXT NOT NULL,
    "targetUserId" TEXT,
    "targetSlotId" TEXT,
    "requestType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PendingPeer',
    "peerAcceptedAt" TIMESTAMP(3),
    "managerReviewedById" TEXT,
    "managerReviewedAt" TIMESTAMP(3),
    "reason" TEXT,
    "managerNote" TEXT,
    "complianceWarnings" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "ShiftSwapRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftHandover" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "staffShiftLogId" TEXT,
    "wingId" TEXT,
    "authorUserId" TEXT NOT NULL,
    "handoverType" TEXT NOT NULL DEFAULT 'General',
    "comment" TEXT NOT NULL,
    "missedTasks" INTEGER NOT NULL DEFAULT 0,
    "incidentCount" INTEGER NOT NULL DEFAULT 0,
    "clinicalFlags" JSONB,
    "lockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "legacyHandoverId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "ShiftHandover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommissionedHoursBudget" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "schemeId" TEXT,
    "residentId" TEXT,
    "commissioningLa" TEXT,
    "poReference" TEXT,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "sharedCoreHoursPerWeek" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "oneToOneHoursPerWeek" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "twoToOneHoursPerWeek" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sleepInNightsPerWeek" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "wakingNightHoursPerWeek" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "CommissionedHoursBudget_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BranchRotaPolicy_branchId_key" ON "BranchRotaPolicy"("branchId");

-- CreateIndex
CREATE INDEX "BranchRotaPolicy_tenantId_idx" ON "BranchRotaPolicy"("tenantId");

-- CreateIndex
CREATE INDEX "RotaPeriod_tenantId_branchId_idx" ON "RotaPeriod"("tenantId", "branchId");

-- CreateIndex
CREATE INDEX "RotaPeriod_status_idx" ON "RotaPeriod"("status");

-- CreateIndex
CREATE UNIQUE INDEX "RotaPeriod_branchId_weekStartDate_key" ON "RotaPeriod"("branchId", "weekStartDate");

-- CreateIndex
CREATE INDEX "SafeStaffingRule_tenantId_branchId_idx" ON "SafeStaffingRule"("tenantId", "branchId");

-- CreateIndex
CREATE INDEX "SafeStaffingRule_wingId_idx" ON "SafeStaffingRule"("wingId");

-- CreateIndex
CREATE INDEX "SafeStaffingRule_schemeId_idx" ON "SafeStaffingRule"("schemeId");

-- CreateIndex
CREATE INDEX "SafeStaffingRule_residentId_idx" ON "SafeStaffingRule"("residentId");

-- CreateIndex
CREATE INDEX "RotaPattern_tenantId_branchId_idx" ON "RotaPattern"("tenantId", "branchId");

-- CreateIndex
CREATE INDEX "RotaPatternSlot_patternId_idx" ON "RotaPatternSlot"("patternId");

-- CreateIndex
CREATE INDEX "ShiftRoleSlot_tenantId_branchId_idx" ON "ShiftRoleSlot"("tenantId", "branchId");

-- CreateIndex
CREATE INDEX "ShiftRoleSlot_shiftId_deletedAt_idx" ON "ShiftRoleSlot"("shiftId", "deletedAt");

-- CreateIndex
CREATE INDEX "ShiftRoleSlot_assignedUserId_deletedAt_idx" ON "ShiftRoleSlot"("assignedUserId", "deletedAt");

-- CreateIndex
CREATE INDEX "ShiftRoleSlot_slotStatus_idx" ON "ShiftRoleSlot"("slotStatus");

-- CreateIndex
CREATE INDEX "OpenShiftOffer_tenantId_branchId_status_idx" ON "OpenShiftOffer"("tenantId", "branchId", "status");

-- CreateIndex
CREATE INDEX "OpenShiftOffer_slotId_idx" ON "OpenShiftOffer"("slotId");

-- CreateIndex
CREATE INDEX "OpenShiftOffer_shiftId_idx" ON "OpenShiftOffer"("shiftId");

-- CreateIndex
CREATE INDEX "OpenShiftOffer_targetUserId_idx" ON "OpenShiftOffer"("targetUserId");

-- CreateIndex
CREATE INDEX "AgencyBooking_slotId_idx" ON "AgencyBooking"("slotId");

-- CreateIndex (at most one active non-cancelled agency booking per slot; allows cancel + rebook history)
CREATE UNIQUE INDEX "AgencyBooking_active_slotId_key" ON "AgencyBooking"("slotId") WHERE "deletedAt" IS NULL AND "status" <> 'Cancelled';

-- CreateIndex
CREATE INDEX "AgencyBooking_tenantId_branchId_status_idx" ON "AgencyBooking"("tenantId", "branchId", "status");

-- CreateIndex
CREATE INDEX "AgencyBooking_shiftId_idx" ON "AgencyBooking"("shiftId");

-- CreateIndex
CREATE INDEX "StaffAvailability_tenantId_branchId_userId_idx" ON "StaffAvailability"("tenantId", "branchId", "userId");

-- CreateIndex
CREATE INDEX "StaffAvailability_userId_kind_idx" ON "StaffAvailability"("userId", "kind");

-- CreateIndex
CREATE INDEX "ShiftSwapRequest_tenantId_branchId_status_idx" ON "ShiftSwapRequest"("tenantId", "branchId", "status");

-- CreateIndex
CREATE INDEX "ShiftSwapRequest_requesterUserId_idx" ON "ShiftSwapRequest"("requesterUserId");

-- CreateIndex
CREATE INDEX "ShiftSwapRequest_targetUserId_idx" ON "ShiftSwapRequest"("targetUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftHandover_legacyHandoverId_key" ON "ShiftHandover"("legacyHandoverId");

-- CreateIndex
CREATE INDEX "ShiftHandover_tenantId_branchId_idx" ON "ShiftHandover"("tenantId", "branchId");

-- CreateIndex
CREATE INDEX "ShiftHandover_shiftId_idx" ON "ShiftHandover"("shiftId");

-- CreateIndex
CREATE INDEX "ShiftHandover_wingId_idx" ON "ShiftHandover"("wingId");

-- CreateIndex
CREATE INDEX "CommissionedHoursBudget_tenantId_branchId_idx" ON "CommissionedHoursBudget"("tenantId", "branchId");

-- CreateIndex
CREATE INDEX "CommissionedHoursBudget_schemeId_idx" ON "CommissionedHoursBudget"("schemeId");

-- CreateIndex
CREATE INDEX "CommissionedHoursBudget_residentId_idx" ON "CommissionedHoursBudget"("residentId");

-- CreateIndex
CREATE INDEX "Shift_tenantId_branchId_startTime_endTime_idx" ON "Shift"("tenantId", "branchId", "startTime", "endTime");

-- CreateIndex
CREATE INDEX "Shift_wingId_startTime_idx" ON "Shift"("wingId", "startTime");

-- CreateIndex
CREATE INDEX "Shift_schemeId_idx" ON "Shift"("schemeId");

-- CreateIndex
CREATE INDEX "Shift_rotaPeriodId_idx" ON "Shift"("rotaPeriodId");

-- CreateIndex
CREATE INDEX "ShiftAssignment_slotId_idx" ON "ShiftAssignment"("slotId");

-- CreateIndex (at most one active assignment per slot; allows soft-unassign + reassign/swap history)
CREATE UNIQUE INDEX "ShiftAssignment_active_slotId_key" ON "ShiftAssignment"("slotId") WHERE "slotId" IS NOT NULL AND "deletedAt" IS NULL;

-- CreateIndex
CREATE INDEX "ShiftAssignment_shiftId_deletedAt_idx" ON "ShiftAssignment"("shiftId", "deletedAt");

-- CreateIndex
CREATE INDEX "ShiftAssignment_userId_deletedAt_idx" ON "ShiftAssignment"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "ShiftAssignment_tenantId_branchId_idx" ON "ShiftAssignment"("tenantId", "branchId");

-- CreateIndex
CREATE INDEX "StaffShiftLog_slotId_idx" ON "StaffShiftLog"("slotId");

-- CreateIndex
CREATE INDEX "StaffShiftLog_attendanceStatus_idx" ON "StaffShiftLog"("attendanceStatus");

-- CreateIndex
CREATE UNIQUE INDEX "LeaveRequest_legacyShiftRequestId_key" ON "LeaveRequest"("legacyShiftRequestId");

-- CreateIndex
CREATE INDEX "LeaveRequest_tenantId_branchId_status_idx" ON "LeaveRequest"("tenantId", "branchId", "status");

-- CreateIndex
CREATE INDEX "LeaveRequest_staffId_startDate_endDate_idx" ON "LeaveRequest"("staffId", "startDate", "endDate");

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "Scheme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_rotaPeriodId_fkey" FOREIGN KEY ("rotaPeriodId") REFERENCES "RotaPeriod"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "RotaPattern"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftAssignment" ADD CONSTRAINT "ShiftAssignment_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "ShiftRoleSlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffShiftLog" ADD CONSTRAINT "StaffShiftLog_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "ShiftRoleSlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BranchRotaPolicy" ADD CONSTRAINT "BranchRotaPolicy_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BranchRotaPolicy" ADD CONSTRAINT "BranchRotaPolicy_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RotaPeriod" ADD CONSTRAINT "RotaPeriod_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RotaPeriod" ADD CONSTRAINT "RotaPeriod_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafeStaffingRule" ADD CONSTRAINT "SafeStaffingRule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafeStaffingRule" ADD CONSTRAINT "SafeStaffingRule_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafeStaffingRule" ADD CONSTRAINT "SafeStaffingRule_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "Scheme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafeStaffingRule" ADD CONSTRAINT "SafeStaffingRule_wingId_fkey" FOREIGN KEY ("wingId") REFERENCES "Wing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafeStaffingRule" ADD CONSTRAINT "SafeStaffingRule_residentId_fkey" FOREIGN KEY ("residentId") REFERENCES "Resident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RotaPattern" ADD CONSTRAINT "RotaPattern_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RotaPattern" ADD CONSTRAINT "RotaPattern_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RotaPattern" ADD CONSTRAINT "RotaPattern_wingId_fkey" FOREIGN KEY ("wingId") REFERENCES "Wing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RotaPattern" ADD CONSTRAINT "RotaPattern_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "Scheme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RotaPatternSlot" ADD CONSTRAINT "RotaPatternSlot_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "RotaPattern"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RotaPatternSlot" ADD CONSTRAINT "RotaPatternSlot_shiftTypeId_fkey" FOREIGN KEY ("shiftTypeId") REFERENCES "ShiftType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RotaPatternSlot" ADD CONSTRAINT "RotaPatternSlot_wingId_fkey" FOREIGN KEY ("wingId") REFERENCES "Wing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RotaPatternSlot" ADD CONSTRAINT "RotaPatternSlot_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "Scheme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RotaPatternSlot" ADD CONSTRAINT "RotaPatternSlot_defaultUserId_fkey" FOREIGN KEY ("defaultUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftRoleSlot" ADD CONSTRAINT "ShiftRoleSlot_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftRoleSlot" ADD CONSTRAINT "ShiftRoleSlot_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftRoleSlot" ADD CONSTRAINT "ShiftRoleSlot_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftRoleSlot" ADD CONSTRAINT "ShiftRoleSlot_assignedUserId_fkey" FOREIGN KEY ("assignedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenShiftOffer" ADD CONSTRAINT "OpenShiftOffer_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenShiftOffer" ADD CONSTRAINT "OpenShiftOffer_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenShiftOffer" ADD CONSTRAINT "OpenShiftOffer_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "ShiftRoleSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenShiftOffer" ADD CONSTRAINT "OpenShiftOffer_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenShiftOffer" ADD CONSTRAINT "OpenShiftOffer_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpenShiftOffer" ADD CONSTRAINT "OpenShiftOffer_claimedById_fkey" FOREIGN KEY ("claimedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyBooking" ADD CONSTRAINT "AgencyBooking_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyBooking" ADD CONSTRAINT "AgencyBooking_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyBooking" ADD CONSTRAINT "AgencyBooking_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "ShiftRoleSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyBooking" ADD CONSTRAINT "AgencyBooking_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAvailability" ADD CONSTRAINT "StaffAvailability_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAvailability" ADD CONSTRAINT "StaffAvailability_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAvailability" ADD CONSTRAINT "StaffAvailability_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftSwapRequest" ADD CONSTRAINT "ShiftSwapRequest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftSwapRequest" ADD CONSTRAINT "ShiftSwapRequest_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftSwapRequest" ADD CONSTRAINT "ShiftSwapRequest_requesterUserId_fkey" FOREIGN KEY ("requesterUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftSwapRequest" ADD CONSTRAINT "ShiftSwapRequest_requesterSlotId_fkey" FOREIGN KEY ("requesterSlotId") REFERENCES "ShiftRoleSlot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftSwapRequest" ADD CONSTRAINT "ShiftSwapRequest_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftSwapRequest" ADD CONSTRAINT "ShiftSwapRequest_targetSlotId_fkey" FOREIGN KEY ("targetSlotId") REFERENCES "ShiftRoleSlot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftHandover" ADD CONSTRAINT "ShiftHandover_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftHandover" ADD CONSTRAINT "ShiftHandover_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftHandover" ADD CONSTRAINT "ShiftHandover_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftHandover" ADD CONSTRAINT "ShiftHandover_staffShiftLogId_fkey" FOREIGN KEY ("staffShiftLogId") REFERENCES "StaffShiftLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftHandover" ADD CONSTRAINT "ShiftHandover_wingId_fkey" FOREIGN KEY ("wingId") REFERENCES "Wing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftHandover" ADD CONSTRAINT "ShiftHandover_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionedHoursBudget" ADD CONSTRAINT "CommissionedHoursBudget_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionedHoursBudget" ADD CONSTRAINT "CommissionedHoursBudget_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionedHoursBudget" ADD CONSTRAINT "CommissionedHoursBudget_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "Scheme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionedHoursBudget" ADD CONSTRAINT "CommissionedHoursBudget_residentId_fkey" FOREIGN KEY ("residentId") REFERENCES "Resident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

