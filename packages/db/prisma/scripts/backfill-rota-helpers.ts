export const NMC_PIN_EXTRACT_REGEX = /\b(\d{2}[A-Z]\d{4}[A-Z])\b/;
const UK_TIMEZONE = "Europe/London";

export function extractNmcPinFromCert(
  name: string,
  skills: readonly string[] = [],
): string | null {
  const combined = `${name} ${skills.join(" ")}`.toUpperCase();
  const match = NMC_PIN_EXTRACT_REGEX.exec(combined);
  return match?.[1] ?? null;
}

export function resolveEffectiveSettingForShift(
  branchCareSetting?: string | null,
  wingCareSettingOverride?: string | null,
): string {
  if (
    wingCareSettingOverride === "SupportedLiving" ||
    wingCareSettingOverride === "ResidentialCare" ||
    wingCareSettingOverride === "NursingCare"
  ) {
    return wingCareSettingOverride;
  }
  if (branchCareSetting === "DualRegistered") return "NursingCare";
  return branchCareSetting || "SupportedLiving";
}

export function deriveBranchCareSetting(careHomeType?: string | null): string {
  if (!careHomeType || !careHomeType.trim()) return "SupportedLiving";
  const lower = careHomeType.trim().toLowerCase();
  if (
    lower.includes("dual") ||
    (lower.includes("nursing") && lower.includes("residential"))
  ) {
    return "DualRegistered";
  }
  if (lower.includes("supported")) return "SupportedLiving";
  if (lower.includes("nursing")) return "NursingCare";
  if (lower.includes("residential") || lower.includes("dementia")) {
    return "ResidentialCare";
  }
  return "SupportedLiving";
}

export function deriveShiftCategory(
  careType?: string | null,
  branchCareSetting?: string | null,
): { shiftCategory: string; isSleepIn: boolean } {
  if (!careType || !careType.trim()) {
    if (branchCareSetting === "NursingCare") {
      return { shiftCategory: "NursingFloor", isSleepIn: false };
    }
    if (branchCareSetting === "ResidentialCare") {
      return { shiftCategory: "ResidentialFloor", isSleepIn: false };
    }
    return { shiftCategory: "SharedCore", isSleepIn: false };
  }
  const lower = careType.trim().toLowerCase();
  if (lower.includes("off") || lower.includes("rest day")) {
    return { shiftCategory: "OffRestDay", isSleepIn: false };
  }
  if (lower.includes("2:1")) {
    return { shiftCategory: "TwoToOne", isSleepIn: false };
  }
  if (lower.includes("1:1")) {
    return { shiftCategory: "OneToOne", isSleepIn: false };
  }
  if (lower.includes("sleep-in") || lower.includes("sleep in")) {
    return { shiftCategory: "SleepIn", isSleepIn: true };
  }
  if (lower.includes("waking night")) {
    return { shiftCategory: "WakingNight", isSleepIn: false };
  }
  if (lower.includes("nursing")) {
    return { shiftCategory: "NursingFloor", isSleepIn: false };
  }
  if (lower.includes("residential")) {
    return { shiftCategory: "ResidentialFloor", isSleepIn: false };
  }
  if (lower.includes("supernumerary")) {
    return { shiftCategory: "Supernumerary", isSleepIn: false };
  }
  if (lower.includes("on-call") || lower.includes("on call")) {
    return { shiftCategory: "OnCall", isSleepIn: false };
  }
  return { shiftCategory: "SharedCore", isSleepIn: false };
}

export function mapAssignmentRoleToOperational(
  role?: string | null,
  branchCareSetting?: string | null,
): {
  operationalRole: string;
  requiresNmcPin: boolean;
  isNurseInCharge: boolean;
  isShiftLeader: boolean;
} {
  const raw = (role ?? "").trim();
  const lower = raw.toLowerCase();
  if (lower.includes("nurse in charge") || lower === "nurseincharge") {
    return {
      operationalRole: "NurseInCharge",
      requiresNmcPin: true,
      isNurseInCharge: true,
      isShiftLeader: true,
    };
  }
  if (lower.includes("clinical lead") || lower === "clinicallead") {
    return {
      operationalRole: "ClinicalLead",
      requiresNmcPin: true,
      isNurseInCharge: true,
      isShiftLeader: true,
    };
  }
  if (lower.includes("nurse") || lower === "rn") {
    return {
      operationalRole: "RegisteredNurse",
      requiresNmcPin: true,
      isNurseInCharge: false,
      isShiftLeader: false,
    };
  }
  if (lower.includes("team leader") || lower === "teamleader") {
    return {
      operationalRole: "TeamLeader",
      requiresNmcPin: false,
      isNurseInCharge: false,
      isShiftLeader: true,
    };
  }
  if (lower.includes("shift leader") || lower === "shiftleader") {
    return {
      operationalRole: "ShiftLeader",
      requiresNmcPin: false,
      isNurseInCharge: false,
      isShiftLeader: true,
    };
  }
  if (lower.includes("senior")) {
    return {
      operationalRole:
        branchCareSetting === "SupportedLiving"
          ? "SeniorSupportWorker"
          : "SeniorCarer",
      requiresNmcPin: false,
      isNurseInCharge: false,
      isShiftLeader: true,
    };
  }
  if (lower.includes("manager")) {
    return {
      operationalRole: "RegisteredManager",
      requiresNmcPin: false,
      isNurseInCharge: false,
      isShiftLeader: true,
    };
  }
  if (branchCareSetting === "NursingCare" || branchCareSetting === "DualRegistered") {
    return {
      operationalRole: "HealthcareAssistant",
      requiresNmcPin: false,
      isNurseInCharge: false,
      isShiftLeader: false,
    };
  }
  if (branchCareSetting === "ResidentialCare") {
    return {
      operationalRole: "CareAssistant",
      requiresNmcPin: false,
      isNurseInCharge: false,
      isShiftLeader: false,
    };
  }
  return {
    operationalRole: "SupportWorker",
    requiresNmcPin: false,
    isNurseInCharge: false,
    isShiftLeader: false,
  };
}

export function normalizeLegacyLeaveStatus(status: string): string {
  if (status === "Rejected") return "Declined";
  if (
    status === "Pending" ||
    status === "Approved" ||
    status === "Declined" ||
    status === "Cancelled"
  ) {
    return status;
  }
  return "Pending";
}

function formatHHmmInZone(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
}

function isFullDayBoundary(startTime: Date, endTime: Date, timeZone: string): boolean {
  const startHHmm = formatHHmmInZone(startTime, timeZone);
  const endHHmm = formatHHmmInZone(endTime, timeZone);
  return startHHmm === "00:00" && (endHHmm === "00:00" || endHHmm === "23:59");
}

export function detectSubDayLeave(startTime: Date, endTime: Date): boolean {
  const durationHours = (endTime.getTime() - startTime.getTime()) / (1000 * 60 * 60);
  if (durationHours <= 0) return false;
  if (
    durationHours >= 22.5 &&
    (isFullDayBoundary(startTime, endTime, UK_TIMEZONE) ||
      isFullDayBoundary(startTime, endTime, "UTC"))
  ) {
    return false;
  }
  return true;
}

/**
 * Legacy 1-day ShiftRequest leaves were often stored with an exclusive next-day
 * 00:00 midnight endTime (e.g. Jul 15 00:00 -> Jul 16 00:00). Because LeaveRequest
 * endDate is evaluated inclusively per UK calendar day, shift exclusive-midnight
 * end boundaries back by 1ms so 1-day leaves stay 1 day rather than 2 days.
 */
export function normalizeFullDayLeaveEndDate(startTime: Date, endTime: Date): Date {
  if (endTime.getTime() <= startTime.getTime()) return endTime;
  const endsAtExclusiveMidnight =
    formatHHmmInZone(endTime, UK_TIMEZONE) === "00:00" ||
    formatHHmmInZone(endTime, "UTC") === "00:00";
  if (endsAtExclusiveMidnight) {
    return new Date(endTime.getTime() - 1);
  }
  return endTime;
}

export interface ParsedSlResidentHours {
  sharedCoreHoursPerWeek: number;
  oneToOneHoursPerWeek: number;
  twoToOneHoursPerWeek: number;
  sleepInNightsPerWeek: number;
  wakingNightHoursPerWeek: number;
  commissioningLa: string | null;
}

function readNum(obj: Record<string, unknown>, keys: readonly string[]): number {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val) && val > 0) return val;
    if (typeof val === "string" && val.trim() !== "") {
      const parsed = Number(val);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return 0;
}

export function parseResidentSupportedLivingHours(
  details: unknown,
): ParsedSlResidentHours | null {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return null;
  }
  const obj = details as Record<string, unknown>;
  const sharedCoreHoursPerWeek = readNum(obj, [
    "sharedCoreHoursPerWeek",
    "sharedHoursPerWeek",
    "coreHoursPerWeek",
    "sharedHours",
  ]);
  const oneToOneHoursPerWeek = readNum(obj, [
    "oneToOneHoursPerWeek",
    "oneToOneHours",
    "commissionedOneToOneHours",
    "dedicatedHoursPerWeek",
    "weeklyOneToOneHours",
  ]);
  const twoToOneHoursPerWeek = readNum(obj, [
    "twoToOneHoursPerWeek",
    "twoToOneHours",
    "commissionedTwoToOneHours",
  ]);
  const sleepInNightsPerWeek = readNum(obj, [
    "sleepInNightsPerWeek",
    "sleepInNights",
    "weeklySleepInNights",
  ]);
  const wakingNightHoursPerWeek = readNum(obj, [
    "wakingNightHoursPerWeek",
    "wakingNightHours",
  ]);

  const total =
    sharedCoreHoursPerWeek +
    oneToOneHoursPerWeek +
    twoToOneHoursPerWeek +
    sleepInNightsPerWeek +
    wakingNightHoursPerWeek;
  if (total <= 0) return null;

  const laRaw = obj.commissioningLa ?? obj.localAuthority ?? obj.fundingAuthority;
  return {
    sharedCoreHoursPerWeek,
    oneToOneHoursPerWeek,
    twoToOneHoursPerWeek,
    sleepInNightsPerWeek,
    wakingNightHoursPerWeek,
    commissioningLa: typeof laRaw === "string" && laRaw.trim() ? laRaw.trim() : null,
  };
}
