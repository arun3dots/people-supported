import type {
  BranchCompliancePolicy,
  CandidateSlotInput,
  CandidateStaffInput,
  ComplianceRuleCode,
  EnforcementLevel,
  ExistingShiftWindowInput,
} from "./types";
import { isRnOperationalRole } from "./setting-defaults";
import {
  calculateWorkedHoursInRange,
  getCandidateUkWeeks,
  hasMatchingCertificationOrTraining,
  isCertStatusValid,
  isDbsStatusValid,
  isRtwStatusValid,
  isValidNmcPin,
} from "./compliance-helpers";

export type PushComplianceFinding = (
  code: ComplianceRuleCode,
  message: string,
  metadata?: Record<string, unknown>,
  explicitLevel?: EnforcementLevel,
) => void;

export function evaluateCredentialCompliance(params: {
  staff: CandidateStaffInput;
  slot: CandidateSlotInput;
  allWorking: readonly ExistingShiftWindowInput[];
  policy: BranchCompliancePolicy;
  now: Date;
  warningDays: number;
  warningCutoffMs: number;
  pushFinding: PushComplianceFinding;
}): void {
  const {
    staff,
    slot,
    allWorking,
    policy,
    now,
    warningDays,
    warningCutoffMs,
    pushFinding,
  } = params;

  // Right to Work & Student Visa weekly hour cap
  const rtw = staff.rightToWork;
  if (rtw == null && policy.requireRtwRecord) {
    pushFinding(
      "RTW_INVALID_OR_EXPIRED",
      `${staff.fullName} has no verified Right to Work record on file.`,
    );
  } else if (rtw) {
    const rtwExpired =
      rtw.expiryDate != null &&
      (rtw.expiryDate.getTime() < slot.endTime.getTime() ||
        rtw.expiryDate.getTime() < now.getTime());
    if (!isRtwStatusValid(rtw.rtwStatus) || rtwExpired) {
      pushFinding(
        "RTW_INVALID_OR_EXPIRED",
        `${staff.fullName}'s Right to Work check is ${rtwExpired ? "expired" : rtw.rtwStatus}.`,
        {
          rtwStatus: rtw.rtwStatus,
          expiryDate: rtw.expiryDate?.toISOString() ?? null,
        },
      );
    } else if (
      rtw.expiryDate != null &&
      rtw.expiryDate.getTime() <= warningCutoffMs
    ) {
      pushFinding(
        "CREDENTIAL_EXPIRING_SOON",
        `${staff.fullName}'s Right to Work expires within ${warningDays} days.`,
        { credential: "RightToWork", expiryDate: rtw.expiryDate.toISOString() },
      );
    }

    if (rtw.maxHoursPerWeek != null && rtw.maxHoursPerWeek > 0) {
      for (const week of getCandidateUkWeeks(slot.startTime, slot.endTime)) {
        const projectedHours = calculateWorkedHoursInRange(
          allWorking,
          week.start,
          week.endExclusive,
          "visa",
        );
        if (projectedHours > rtw.maxHoursPerWeek) {
          pushFinding(
            "VISA_WEEKLY_HOUR_CAP",
            `${staff.fullName} would reach ${projectedHours}h in week ${week.weekStartKey}, exceeding the ${rtw.maxHoursPerWeek}h visa limit.`,
            {
              weekStartKey: week.weekStartKey,
              projectedHours,
              maxHoursPerWeek: rtw.maxHoursPerWeek,
            },
          );
          break;
        }
      }
    }
  }

  // NMC PIN check for RN / Nurse-in-Charge slots
  const needsNmc =
    Boolean(slot.requiresNmcPin) || isRnOperationalRole(slot.operationalRole);
  if (needsNmc) {
    const pinValid = isValidNmcPin(staff.nmcPin);
    const pinExpired =
      staff.nmcPinExpiry != null &&
      staff.nmcPinExpiry.getTime() < slot.endTime.getTime();
    if (!pinValid || pinExpired) {
      pushFinding(
        "NMC_PIN_MISSING_OR_EXPIRED",
        !pinValid
          ? `${staff.fullName} does not have a valid UK NMC PIN for this nursing role.`
          : `${staff.fullName}'s NMC PIN (${staff.nmcPin}) is expired for this shift.`,
        {
          nmcPin: staff.nmcPin ?? null,
          nmcPinExpiry: staff.nmcPinExpiry?.toISOString() ?? null,
        },
      );
    } else if (
      staff.nmcPinExpiry != null &&
      staff.nmcPinExpiry.getTime() <= warningCutoffMs
    ) {
      pushFinding(
        "CREDENTIAL_EXPIRING_SOON",
        `${staff.fullName}'s NMC PIN expires within ${warningDays} days.`,
        { credential: "NmcPin", expiryDate: staff.nmcPinExpiry.toISOString() },
      );
    }
  }

  // Resident safeguarding, preferred carers & required certifications
  const requiredCerts = new Set<string>();
  for (const resident of slot.residents ?? []) {
    if (resident.doNotAssignIds.includes(staff.userId)) {
      pushFinding(
        "RESIDENT_DO_NOT_ASSIGN",
        `Safeguarding block: ${staff.fullName} is on ${resident.fullName}'s Do-Not-Assign list.`,
        { residentId: resident.id, residentName: resident.fullName },
      );
    }
    if (
      resident.preferredCarerIds.length > 0 &&
      !resident.preferredCarerIds.includes(staff.userId)
    ) {
      pushFinding(
        "RESIDENT_NON_PREFERRED_CARER",
        `${staff.fullName} is not in ${resident.fullName}'s preferred carers list.`,
        { residentId: resident.id, residentName: resident.fullName },
      );
    }
    for (const cert of resident.requiredCertifications) {
      if (cert.trim()) requiredCerts.add(cert.trim());
    }
  }
  if (slot.requiresMedsCompetent) {
    requiredCerts.add("Medication Administration");
  }

  if (requiredCerts.size > 0) {
    const missing: string[] = [];
    for (const reqCert of requiredCerts) {
      if (
        !hasMatchingCertificationOrTraining(
          reqCert,
          staff.certifications ?? [],
          staff.trainings ?? [],
          slot.endTime,
        )
      ) {
        missing.push(reqCert);
      }
    }
    if (missing.length > 0) {
      pushFinding(
        "REQUIRED_CERTIFICATION_MISSING",
        `${staff.fullName} is missing valid certification/training: ${missing.join(", ")}.`,
        { missingCertifications: missing },
      );
    }
  }

  // DBS check (normalized Clear | Verified)
  const dbs = staff.dbsCheck;
  const dbsExpired =
    dbs?.expiryDate != null && dbs.expiryDate.getTime() < slot.endTime.getTime();
  if (!dbs || !isDbsStatusValid(dbs.status) || dbsExpired) {
    pushFinding(
      "DBS_MISSING_OR_EXPIRED",
      !dbs
        ? `${staff.fullName} has no DBS check on file.`
        : `${staff.fullName}'s DBS check is ${dbsExpired ? "expired" : dbs.status}.`,
      {
        dbsStatus: dbs?.status ?? null,
        expiryDate: dbs?.expiryDate?.toISOString() ?? null,
      },
    );
  } else if (
    dbs.expiryDate != null &&
    dbs.expiryDate.getTime() <= warningCutoffMs
  ) {
    pushFinding(
      "CREDENTIAL_EXPIRING_SOON",
      `${staff.fullName}'s DBS check expires within ${warningDays} days.`,
      { credential: "DBS", expiryDate: dbs.expiryDate.toISOString() },
    );
  }

  // Upcoming certification & training expiries within warning window
  const warnedCerts = new Set<string>();
  for (const cert of staff.certifications ?? []) {
    if (!isCertStatusValid(cert.status)) continue;
    const expMs = cert.expiryDate.getTime();
    if (expMs >= slot.endTime.getTime() && expMs <= warningCutoffMs) {
      const key = `cert:${cert.name.trim().toLowerCase()}`;
      if (warnedCerts.has(key)) continue;
      warnedCerts.add(key);
      pushFinding(
        "CREDENTIAL_EXPIRING_SOON",
        `${staff.fullName}'s certification "${cert.name}" expires within ${warningDays} days.`,
        { credential: cert.name, expiryDate: cert.expiryDate.toISOString() },
      );
    }
  }
  for (const training of staff.trainings ?? []) {
    const expMs = training.expiryDate.getTime();
    if (expMs >= slot.endTime.getTime() && expMs <= warningCutoffMs) {
      const key = `train:${training.type.trim().toLowerCase()}`;
      if (warnedCerts.has(key)) continue;
      warnedCerts.add(key);
      pushFinding(
        "CREDENTIAL_EXPIRING_SOON",
        `${staff.fullName}'s training "${training.type}" expires within ${warningDays} days.`,
        { credential: training.type, expiryDate: training.expiryDate.toISOString() },
      );
    }
  }
}
