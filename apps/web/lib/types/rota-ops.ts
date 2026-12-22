import type {
  ComplianceEvaluationResult,
  SafeStaffingEvaluationResult,
  SlReconciliationResult,
} from "@repo/rota-engine";
import type {
  AgencyBookingSummarySlot,
  ShiftRoleSlotItem,
} from "./rota-core";

export interface OpenShiftOfferItem {
  id: string;
  tenantId: string;
  branchId: string;
  slotId: string;
  shiftId: string;
  targetUserId?: string | null;
  channel: "InternalPool" | "BankPool" | "DirectOffer";
  status: "Open" | "Claimed" | "Approved" | "Rejected" | "Expired" | "Withdrawn";
  claimedById?: string | null;
  claimedAt?: string | null;
  reviewedById?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  slot: ShiftRoleSlotItem;
  shift: {
    id: string;
    startTime: string;
    endTime: string;
    shiftCategory: string;
    careType?: string | null;
    status: string;
    type?: { id: string; name: string } | null;
    wing?: { id: string; name: string } | null;
  };
  targetUser?: { id: string; fullName: string; email: string } | null;
  claimedBy?: { id: string; fullName: string; email: string } | null;
  compliancePreview?: ComplianceEvaluationResult;
}

export interface AgencyBookingItem extends AgencyBookingSummarySlot {
  tenantId: string;
  branchId: string;
  slotId: string;
  shiftId: string;
  createdAt: string;
  slot?: ShiftRoleSlotItem;
  shift?: {
    id: string;
    startTime: string;
    endTime: string;
    shiftCategory: string;
    type?: { id: string; name: string } | null;
    wing?: { id: string; name: string } | null;
  };
}

export interface AgencySummaryResponse {
  totalBookings: number;
  activeBookings: number;
  cancelledBookings: number;
  totalHours: number;
  totalEstimatedCost: number;
  byAgency: Array<{
    agencyName: string;
    shifts: number;
    hours: number;
    estimatedCost: number;
  }>;
  byRole: Array<{
    operationalRole: string;
    shifts: number;
    hours: number;
    estimatedCost: number;
  }>;
}

export interface StaffAvailabilityItem {
  id: string;
  tenantId: string;
  branchId: string;
  userId: string;
  kind: "RecurringWeekly" | "DateOverride";
  dayOfWeek?: number | null;
  specificDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  preference: "Available" | "Preferred" | "Unavailable";
  notes?: string | null;
  user?: { id: string; fullName: string; email: string } | null;
}

export interface ShiftSwapRequestItem {
  id: string;
  tenantId: string;
  branchId: string;
  requesterUserId: string;
  requesterSlotId: string;
  targetUserId?: string | null;
  targetSlotId?: string | null;
  requestType: "Swap" | "Cover";
  status:
    | "PendingPeer"
    | "PendingManager"
    | "Approved"
    | "Rejected"
    | "Cancelled";
  peerAcceptedAt?: string | null;
  managerReviewedAt?: string | null;
  reason?: string | null;
  managerNote?: string | null;
  createdAt: string;
  requesterUser?: { id: string; fullName: string; email: string } | null;
  targetUser?: { id: string; fullName: string; email: string } | null;
  requesterSlot?: {
    id: string;
    operationalRole: string;
    shift: {
      id: string;
      startTime: string;
      endTime: string;
      type?: { id: string; name: string } | null;
      wing?: { id: string; name: string } | null;
    };
  };
  targetSlot?: {
    id: string;
    operationalRole: string;
    shift: {
      id: string;
      startTime: string;
      endTime: string;
      type?: { id: string; name: string } | null;
      wing?: { id: string; name: string } | null;
    };
  } | null;
}

export interface ShiftHandoverItem {
  id: string;
  shiftId: string;
  staffShiftLogId?: string | null;
  wingId?: string | null;
  authorUserId: string;
  authorName?: string;
  authorRole?: string | null;
  handoverType: "General" | "ClinicalRN" | "ShiftLeader" | "Property";
  comment: string;
  missedTasks: number;
  incidentCount: number;
  clinicalFlags?: Record<string, unknown> | null;
  lockedAt: string;
  createdAt: string;
}

export interface AttendanceLogItem {
  id: string;
  shiftId: string;
  userId: string;
  slotId?: string | null;
  actualStartTime: string;
  actualEndTime?: string | null;
  adjustedStartTime?: string | null;
  adjustedEndTime?: string | null;
  adjustedBreakMinutes?: number | null;
  disturbedSleepMinutes: number;
  disturbedSleepNotes?: string | null;
  clockInGeofenceStatus?:
    | "Inside"
    | "Outside"
    | "Bypassed"
    | "NotRequired"
    | null;
  attendanceStatus: "Pending" | "Approved" | "Disputed" | "Locked";
  adjustmentReason?: string | null;
  adjustedAt?: string | null;
  status: string;
  effectiveStartTime: string;
  effectiveEndTime?: string | null;
  durationBreakdown?: {
    grossHours: number;
    wakingHours: number;
    paidHours: number;
    sleepInNights: number;
    disturbedSleepHours: number;
  } | null;
  user: {
    id: string;
    fullName: string;
    email: string;
    role?: { name: string } | null;
  };
  shift: {
    id: string;
    startTime: string;
    endTime: string;
    shiftCategory: string;
    careType?: string | null;
    breakDurationMinutes: number;
    isBreakPaid: boolean;
    isSleepIn: boolean;
    wing?: { id: string; name: string } | null;
    type?: { id: string; name: string } | null;
  };
  slot?: {
    id: string;
    operationalRole: string;
    isNurseInCharge: boolean;
    isShiftLeader: boolean;
  } | null;
  shiftHandovers: Array<{
    id: string;
    handoverType: string;
    comment: string;
    missedTasks: number;
    incidentCount: number;
    createdAt: string;
    authorUser?: { id: string; fullName: string } | null;
  }>;
}

export interface CommissionedHoursBudgetItem {
  id: string;
  tenantId: string;
  branchId: string;
  schemeId?: string | null;
  residentId?: string | null;
  commissioningLa?: string | null;
  poReference?: string | null;
  effectiveFrom: string;
  effectiveTo?: string | null;
  sharedCoreHoursPerWeek: number;
  oneToOneHoursPerWeek: number;
  twoToOneHoursPerWeek: number;
  sleepInNightsPerWeek: number;
  wakingNightHoursPerWeek: number;
  notes?: string | null;
  scheme?: { id: string; name: string; commissioningLa?: string | null } | null;
  resident?: { id: string; fullName: string } | null;
}

export type {
  ComplianceEvaluationResult,
  SafeStaffingEvaluationResult,
  SlReconciliationResult,
};
