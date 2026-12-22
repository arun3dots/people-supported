import type { SlBudgetInput, SlReconciliationResult } from '@repo/rota-engine';
import type { UpdateCommissionedHoursBudgetDTO } from '@repo/schema';
import { formatCsv } from '../../common/utils/csv.util';

export function buildBudgetUpdateData(
  dto: UpdateCommissionedHoursBudgetDTO,
  actorUserId: string,
) {
  return {
    ...(dto.schemeId !== undefined ? { schemeId: dto.schemeId } : {}),
    ...(dto.residentId !== undefined ? { residentId: dto.residentId } : {}),
    ...(dto.commissioningLa !== undefined
      ? { commissioningLa: dto.commissioningLa }
      : {}),
    ...(dto.poReference !== undefined ? { poReference: dto.poReference } : {}),
    ...(dto.effectiveFrom !== undefined
      ? { effectiveFrom: new Date(dto.effectiveFrom) }
      : {}),
    ...(dto.effectiveTo !== undefined
      ? { effectiveTo: dto.effectiveTo ? new Date(dto.effectiveTo) : null }
      : {}),
    ...(dto.sharedCoreHoursPerWeek !== undefined
      ? { sharedCoreHoursPerWeek: dto.sharedCoreHoursPerWeek }
      : {}),
    ...(dto.oneToOneHoursPerWeek !== undefined
      ? { oneToOneHoursPerWeek: dto.oneToOneHoursPerWeek }
      : {}),
    ...(dto.twoToOneHoursPerWeek !== undefined
      ? { twoToOneHoursPerWeek: dto.twoToOneHoursPerWeek }
      : {}),
    ...(dto.sleepInNightsPerWeek !== undefined
      ? { sleepInNightsPerWeek: dto.sleepInNightsPerWeek }
      : {}),
    ...(dto.wakingNightHoursPerWeek !== undefined
      ? { wakingNightHoursPerWeek: dto.wakingNightHoursPerWeek }
      : {}),
    ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
    updatedById: actorUserId,
  };
}

function readNumericField(
  obj: Record<string, unknown>,
  keys: readonly string[],
): number {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return 0;
}

export function assembleSlBudgetsWithFallbacks(params: {
  explicitBudgets: Array<{
    id: string;
    schemeId: string | null;
    residentId: string | null;
    commissioningLa: string | null;
    poReference: string | null;
    sharedCoreHoursPerWeek: number;
    oneToOneHoursPerWeek: number;
    twoToOneHoursPerWeek: number;
    sleepInNightsPerWeek: number;
    wakingNightHoursPerWeek: number;
    scheme: { id: string; name: string; commissioningLa: string | null } | null;
    resident: { id: string; fullName: string } | null;
  }>;
  schemes: Array<{
    id: string;
    name: string;
    commissioningLa: string | null;
    commissionedHours: number | null;
  }>;
  residents: Array<{
    id: string;
    fullName: string;
    supportedLivingDetails: unknown;
  }>;
  filterSchemeId?: string;
  filterResidentId?: string;
}): SlBudgetInput[] {
  const budgets: SlBudgetInput[] = [];
  const coveredSchemeIds = new Set<string>();
  const coveredResidentIds = new Set<string>();

  for (const b of params.explicitBudgets) {
    if (b.residentId) coveredResidentIds.add(b.residentId);
    else if (b.schemeId) coveredSchemeIds.add(b.schemeId);

    budgets.push({
      id: b.id,
      scopeType: b.residentId ? 'Resident' : 'Scheme',
      schemeId: b.schemeId,
      schemeName: b.scheme?.name ?? null,
      residentId: b.residentId,
      residentName: b.resident?.fullName ?? null,
      commissioningLa: b.commissioningLa ?? b.scheme?.commissioningLa ?? null,
      poReference: b.poReference,
      sharedCoreHoursPerWeek: b.sharedCoreHoursPerWeek,
      oneToOneHoursPerWeek: b.oneToOneHoursPerWeek,
      twoToOneHoursPerWeek: b.twoToOneHoursPerWeek,
      sleepInNightsPerWeek: b.sleepInNightsPerWeek,
      wakingNightHoursPerWeek: b.wakingNightHoursPerWeek,
    });
  }

  if (!params.filterResidentId) {
    for (const scheme of params.schemes) {
      if (
        coveredSchemeIds.has(scheme.id) ||
        !scheme.commissionedHours ||
        scheme.commissionedHours <= 0
      ) {
        continue;
      }
      budgets.push({
        id: `scheme-fallback:${scheme.id}`,
        scopeType: 'Scheme',
        schemeId: scheme.id,
        schemeName: scheme.name,
        residentId: null,
        residentName: null,
        commissioningLa: scheme.commissioningLa ?? null,
        poReference: null,
        sharedCoreHoursPerWeek: scheme.commissionedHours,
        oneToOneHoursPerWeek: 0,
        twoToOneHoursPerWeek: 0,
        sleepInNightsPerWeek: 0,
        wakingNightHoursPerWeek: 0,
      });
    }
  }

  if (!params.filterSchemeId) {
    for (const res of params.residents) {
      if (coveredResidentIds.has(res.id)) continue;
      const details =
        res.supportedLivingDetails &&
        typeof res.supportedLivingDetails === 'object' &&
        !Array.isArray(res.supportedLivingDetails)
          ? (res.supportedLivingDetails as Record<string, unknown>)
          : null;
      if (!details) continue;

      const oneToOne = readNumericField(details, [
        'oneToOneHoursPerWeek',
        'supportHoursPerWeek',
        'commissionedHoursPerWeek',
      ]);
      const twoToOne = readNumericField(details, ['twoToOneHoursPerWeek']);
      const sleepIns = readNumericField(details, ['sleepInNightsPerWeek']);
      const wakingNights = readNumericField(details, [
        'wakingNightHoursPerWeek',
      ]);
      if (oneToOne + twoToOne + sleepIns + wakingNights <= 0) continue;

      budgets.push({
        id: `resident-fallback:${res.id}`,
        scopeType: 'Resident',
        schemeId: null,
        schemeName: null,
        residentId: res.id,
        residentName: res.fullName,
        commissioningLa:
          typeof details.commissioningLa === 'string'
            ? details.commissioningLa
            : null,
        poReference:
          typeof details.poReference === 'string' ? details.poReference : null,
        sharedCoreHoursPerWeek: 0,
        oneToOneHoursPerWeek: oneToOne,
        twoToOneHoursPerWeek: twoToOne,
        sleepInNightsPerWeek: sleepIns,
        wakingNightHoursPerWeek: wakingNights,
      });
    }
  }

  return budgets;
}

export function buildSlReconciliationCsvContent(
  result: SlReconciliationResult,
): { filename: string; content: string; rowCount: number } {
  const headers = [
    'scope_type',
    'scheme_name',
    'resident_name',
    'commissioning_la',
    'po_reference',
    'period_from',
    'period_to',
    'commissioned_waking_hours',
    'rostered_waking_hours',
    'delivered_waking_hours',
    'waking_variance_hours',
    'sleep_in_nights_commissioned',
    'sleep_in_nights_delivered',
    'disturbed_sleep_hours',
    'unverified_attendance_count',
    'understaffed_2to1_count',
  ];

  const rows = result.rows.map((r) => [
    r.scopeType,
    r.schemeName ?? '',
    r.residentName ?? '',
    r.commissioningLa ?? '',
    r.poReference ?? '',
    result.fromDateKey,
    result.toDateKey,
    String(r.totalCommissionedWakingHours),
    String(r.totalRosteredWakingHours),
    String(r.totalDeliveredWakingHours),
    String(r.wakingVarianceHours),
    String(r.totalSleepInNightsCommissioned),
    String(r.totalSleepInNightsDelivered),
    String(r.totalDisturbedSleepHours),
    String(r.unverifiedAttendanceCount),
    String(r.understaffedTwoToOneCount),
  ]);

  return {
    filename: `sl-la-reconciliation-${result.fromDateKey}_${result.toDateKey}.csv`,
    content: formatCsv(headers, rows),
    rowCount: rows.length,
  };
}
