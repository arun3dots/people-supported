import type {
  CareSetting,
  ShiftBand,
  ShiftCategory,
  SlotStatus,
  WingCareSetting,
} from "./types";

export interface RoleRequirementBlueprint {
  operationalRole: string;
  minCount: number;
  requiresNmcPin?: boolean;
  requiresMedsCompetent?: boolean;
  isNurseInCharge?: boolean;
  isShiftLeader?: boolean;
}

export interface SafeStaffingRuleInput {
  id: string;
  name: string;
  wingId?: string | null;
  schemeId?: string | null;
  residentId?: string | null;
  dayOfWeek?: number | null;
  shiftBand: ShiftBand | string;
  startTime: string;
  endTime: string;
  shiftCategory: ShiftCategory | string;
  minStaffCount: number;
  roleRequirements: readonly RoleRequirementBlueprint[];
  isActive?: boolean;
}

export interface SafeStaffingSlotInput {
  id: string;
  operationalRole: string;
  slotStatus: SlotStatus | string;
  isNurseInCharge?: boolean;
  isShiftLeader?: boolean;
  isSupernumerary?: boolean;
  requiresNmcPin?: boolean;
  requiresMedsCompetent?: boolean;
  assignedUserId?: string | null;
  agencyBookingId?: string | null;
  assignedResidentIds?: readonly string[];
}

export interface SafeStaffingShiftInput {
  id: string;
  wingId?: string | null;
  schemeId?: string | null;
  startTime: Date;
  endTime: Date;
  status: string;
  shiftCategory?: ShiftCategory | string | null;
  careType?: string | null;
  requiredHeadcount?: number;
  targetResidentIds?: readonly string[];
  slots: readonly SafeStaffingSlotInput[];
}

export interface SafeStaffingWingMeta {
  id: string;
  name: string;
  careSettingOverride?: WingCareSetting | string | null;
}

export type SafeStaffingGapKind =
  | "HEADCOUNT_SHORTFALL"
  | "ROLE_SHORTFALL"
  | "RN_24_7_GAP"
  | "NURSE_IN_CHARGE_MISSING"
  | "SHIFT_LEADER_MISSING"
  | "MEDS_LEAD_MISSING"
  | "TWO_TO_ONE_UNDERFILLED";

export interface SafeStaffingGap {
  kind: SafeStaffingGapKind;
  severity: "Critical" | "Warning";
  ukDateKey: string;
  shiftBand: string;
  ruleId?: string;
  ruleName?: string;
  wingId?: string | null;
  wingName?: string | null;
  schemeId?: string | null;
  residentId?: string | null;
  shiftId?: string;
  required: number;
  filled: number;
  shortfall: number;
  message: string;
}

export interface WingBandCoverageRow {
  ukDateKey: string;
  ruleId: string;
  ruleName: string;
  wingId: string | null;
  wingName: string | null;
  effectiveSetting: WingCareSetting;
  shiftBand: string;
  requiredStaff: number;
  filledStaff: number;
  rnRequired: number;
  rnFilled: number;
  hasGap: boolean;
}

export interface SafeStaffingEvaluationResult {
  totalGaps: number;
  criticalGaps: number;
  warningGaps: number;
  gaps: SafeStaffingGap[];
  wingBandMatrix: WingBandCoverageRow[];
}

export interface EvaluateSafeStaffingInput {
  branchCareSetting: CareSetting;
  fromDateKey: string;
  toDateKey: string;
  rules: readonly SafeStaffingRuleInput[];
  shifts: readonly SafeStaffingShiftInput[];
  wings?: readonly SafeStaffingWingMeta[];
  includeDrafts?: boolean;
}
