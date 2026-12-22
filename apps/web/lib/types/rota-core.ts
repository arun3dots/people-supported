import type {
  CareSetting,
  ComplianceEvaluationResult,
  ComplianceRuleCode,
  EnforcementLevel,
  OperationalRoleDefinition,
  RotaPeriodStatus,
  SafeStaffingEvaluationResult,
  SettingTerminology,
  ShiftBand,
  ShiftCategory,
  SlotStatus,
  WingCareSetting,
} from "@repo/rota-engine";
import type {
  CustomOperationalRoleDTO,
  RoleRequirementDTO,
  RotaPatternSlotDTO,
} from "@repo/schema";

export interface BranchWingSettingItem {
  id: string;
  name: string;
  careSettingOverride: WingCareSetting | null;
  effectiveCareSetting: WingCareSetting;
  latitude: number | null;
  longitude: number | null;
  geofenceRadiusMeters: number | null;
}

export interface BranchRotaPolicyResponse {
  branchId: string;
  branchName: string;
  careSetting: CareSetting;
  terminology: SettingTerminology;
  defaultOperationalRoles: readonly OperationalRoleDefinition[];
  customOperationalRoles: CustomOperationalRoleDTO[];
  defaultRuleEnforcement: Record<ComplianceRuleCode, EnforcementLevel>;
  policy: {
    id: string | null;
    earlyClockInMinutes: number;
    lateClockInGraceMinutes: number;
    requireGeofence: boolean;
    allowManagerSelfAssign: boolean;
    defaultBreakMinutes: number;
    breaksPaid: boolean;
    ruleOverrides: Partial<Record<ComplianceRuleCode, EnforcementLevel>>;
  };
  geofence: {
    latitude: number | null;
    longitude: number | null;
    geofenceRadiusMeters: number | null;
  };
  wings: BranchWingSettingItem[];
}

export interface RotaPeriodItem {
  id: string;
  tenantId: string;
  branchId: string;
  weekStartDate: string;
  status: RotaPeriodStatus;
  publishedAt?: string | null;
  publishedById?: string | null;
  lockedAt?: string | null;
  lockedById?: string | null;
  unlockReason?: string | null;
}

export interface PublishRotaPeriodResponse {
  period: RotaPeriodItem;
  publishedShiftCount: number;
  safeStaffingGaps: SafeStaffingEvaluationResult;
}

export interface SafeStaffingRuleItem {
  id: string;
  tenantId: string;
  branchId: string;
  schemeId?: string | null;
  wingId?: string | null;
  residentId?: string | null;
  name: string;
  dayOfWeek?: number | null;
  shiftBand: ShiftBand;
  startTime: string;
  endTime: string;
  shiftCategory: ShiftCategory;
  minStaffCount: number;
  roleRequirements: RoleRequirementDTO[];
  weeklyCommissionedHours?: number | null;
  isActive: boolean;
  wing?: { id: string; name: string; careSettingOverride?: string | null } | null;
  scheme?: { id: string; name: string } | null;
  resident?: { id: string; fullName: string } | null;
}

export interface RotaPatternItem {
  id: string;
  tenantId: string;
  branchId: string;
  name: string;
  cycleWeeks: number;
  wingId?: string | null;
  schemeId?: string | null;
  isActive: boolean;
  wing?: { id: string; name: string } | null;
  scheme?: { id: string; name: string } | null;
  slots: RotaPatternSlotDTO[];
}

export interface ExpandedPatternSlotPreview {
  slotIndex: number;
  operationalRole: string;
  slotStatus: "Open" | "Assigned";
  assignedUserId: string | null;
  isNurseInCharge: boolean;
  isShiftLeader: boolean;
  requiresNmcPin: boolean;
  requiresMedsCompetent: boolean;
  assignedResidentIds: string[];
}

export interface ExpandedPatternShiftPreview {
  templateSlotId: string;
  ukDateKey: string;
  weekIndex: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  shiftWindow: string;
  shiftTypeId: string | null;
  shiftCategory: string;
  isSleepIn: boolean;
  wingId: string | null;
  schemeId: string | null;
  targetResidentIds: string[];
  requiredHeadcount: number;
  breakDurationMinutes: number;
  isBreakPaid: boolean;
  slots: ExpandedPatternSlotPreview[];
  duplicateConflictShiftIds: string[];
}

export interface RotaPatternPreviewResponse {
  patternId: string;
  patternName: string;
  cycleWeeks: number;
  anchorWeekStartKey: string;
  fromDateKey: string;
  toDateKey: string;
  shifts: ExpandedPatternShiftPreview[];
  totalShifts: number;
  totalSlots: number;
  duplicateConflictsCount: number;
  compliancePreview: Record<string, ComplianceEvaluationResult>;
}

export interface RotaPatternApplyResponse {
  patternId: string;
  createdShiftsCount: number;
  createdShiftIds: string[];
  skippedDuplicatesCount: number;
  unassignedDueToHardBlock: Array<{
    ukDateKey: string;
    templateSlotId: string;
    userId: string;
    reasons: string[];
  }>;
}

export interface AgencyBookingSummarySlot {
  id: string;
  agencyName: string;
  workerName: string;
  workerPhone?: string | null;
  operationalRole: string;
  nmcPin?: string | null;
  dbsVerified: boolean;
  rtwVerified: boolean;
  complianceNotes?: string | null;
  hourlyRate?: number | null;
  estimatedCost?: number | null;
  bookingRef?: string | null;
  status: "Requested" | "Confirmed" | "Attended" | "Cancelled" | "NoShow";
}

export interface ShiftRoleSlotItem {
  id: string;
  shiftId: string;
  operationalRole: string;
  slotIndex: number;
  slotStatus: SlotStatus;
  isNurseInCharge: boolean;
  isShiftLeader: boolean;
  isSupernumerary: boolean;
  requiresNmcPin: boolean;
  requiresMedsCompetent: boolean;
  assignedUserId?: string | null;
  agencyBookingId?: string | null;
  assignedResidentIds: string[];
  assignedRoomIds: string[];
  overrideReason?: string | null;
  flagCompliance?: boolean;
  assignedUser?: {
    id: string;
    fullName: string;
    email: string;
    role?: { name: string } | null;
  } | null;
  agencyBookings?: AgencyBookingSummarySlot[];
  openOffers?: Array<{
    id: string;
    channel: string;
    status: string;
    claimedById?: string | null;
  }>;
}
