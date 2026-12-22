export type SlReconciliationCategory =
  | "SharedCore"
  | "OneToOne"
  | "TwoToOne"
  | "SleepIn"
  | "WakingNight";

export interface SlBudgetInput {
  id: string;
  scopeType: "Scheme" | "Resident";
  schemeId?: string | null;
  schemeName?: string | null;
  residentId?: string | null;
  residentName?: string | null;
  commissioningLa?: string | null;
  poReference?: string | null;
  sharedCoreHoursPerWeek: number;
  oneToOneHoursPerWeek: number;
  twoToOneHoursPerWeek: number;
  sleepInNightsPerWeek: number;
  wakingNightHoursPerWeek: number;
}

export interface SlShiftSlotInput {
  id: string;
  slotStatus: string;
  isSupernumerary?: boolean;
  assignedUserId?: string | null;
  assignedResidentIds?: readonly string[];
}

export interface SlShiftLogInput {
  userId: string;
  slotId?: string | null;
  actualStartTime: Date;
  actualEndTime?: Date | null;
  adjustedStartTime?: Date | null;
  adjustedEndTime?: Date | null;
  adjustedBreakMinutes?: number | null;
  disturbedSleepMinutes?: number;
  attendanceStatus?: string | null;
}

export interface SlShiftInput {
  id: string;
  schemeId?: string | null;
  targetResidentIds?: readonly string[];
  startTime: Date;
  endTime: Date;
  status: string;
  shiftCategory: string;
  requiredHeadcount?: number;
  breakDurationMinutes?: number;
  isBreakPaid?: boolean;
  isSleepIn?: boolean;
  slots: readonly SlShiftSlotInput[];
  logs: readonly SlShiftLogInput[];
}

export interface SlCategoryMetrics {
  category: SlReconciliationCategory;
  unit: "hours" | "nights";
  commissioned: number;
  rosteredSupport: number;
  rosteredStaffHours: number;
  deliveredSupport: number;
  deliveredStaffHours: number;
  disturbedSleepHours: number;
  variance: number;
  variancePercent: number | null;
  riskFlag: "OnTrack" | "UnderDelivered" | "OverDelivered";
}

export interface SlBudgetReconciliationRow {
  budgetId: string;
  scopeType: "Scheme" | "Resident";
  schemeId: string | null;
  schemeName: string | null;
  residentId: string | null;
  residentName: string | null;
  commissioningLa: string | null;
  poReference: string | null;
  periodWeeks: number;
  categories: SlCategoryMetrics[];
  totalCommissionedWakingHours: number;
  totalRosteredWakingHours: number;
  totalDeliveredWakingHours: number;
  totalDisturbedSleepHours: number;
  totalSleepInNightsCommissioned: number;
  totalSleepInNightsDelivered: number;
  wakingVarianceHours: number;
  unverifiedAttendanceCount: number;
  understaffedTwoToOneCount: number;
}

export interface SlReconciliationResult {
  fromDateKey: string;
  toDateKey: string;
  periodDays: number;
  periodWeeks: number;
  rows: SlBudgetReconciliationRow[];
}

export interface CalculateSlReconciliationInput {
  fromDateKey: string;
  toDateKey: string;
  budgets: readonly SlBudgetInput[];
  shifts: readonly SlShiftInput[];
  asOf?: Date;
}
