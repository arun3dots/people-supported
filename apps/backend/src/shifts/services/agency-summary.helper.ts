export interface AgencyBookingSummaryInput {
  agencyName: string;
  operationalRole: string;
  status: string;
  hourlyRate: number | null;
  estimatedCost: number | null;
  shift: { startTime: Date; endTime: Date };
}

export function summarizeAgencyBookings(
  bookings: readonly AgencyBookingSummaryInput[],
) {
  const byAgency = new Map<
    string,
    { agencyName: string; shifts: number; hours: number; estimatedCost: number }
  >();
  const byRole = new Map<
    string,
    {
      operationalRole: string;
      shifts: number;
      hours: number;
      estimatedCost: number;
    }
  >();

  let totalHours = 0;
  let totalEstimatedCost = 0;
  let activeBookings = 0;
  let cancelledBookings = 0;

  for (const b of bookings) {
    if (b.status === 'Cancelled') {
      cancelledBookings++;
      continue;
    }
    activeBookings++;
    const hrs = Math.max(
      0,
      (b.shift.endTime.getTime() - b.shift.startTime.getTime()) / 3_600_000,
    );
    const cost = b.estimatedCost ?? (b.hourlyRate ? b.hourlyRate * hrs : 0);
    totalHours += hrs;
    totalEstimatedCost += cost;

    const ag = byAgency.get(b.agencyName) ?? {
      agencyName: b.agencyName,
      shifts: 0,
      hours: 0,
      estimatedCost: 0,
    };
    ag.shifts += 1;
    ag.hours = Math.round((ag.hours + hrs) * 100) / 100;
    ag.estimatedCost = Math.round((ag.estimatedCost + cost) * 100) / 100;
    byAgency.set(b.agencyName, ag);

    const rl = byRole.get(b.operationalRole) ?? {
      operationalRole: b.operationalRole,
      shifts: 0,
      hours: 0,
      estimatedCost: 0,
    };
    rl.shifts += 1;
    rl.hours = Math.round((rl.hours + hrs) * 100) / 100;
    rl.estimatedCost = Math.round((rl.estimatedCost + cost) * 100) / 100;
    byRole.set(b.operationalRole, rl);
  }

  return {
    totalBookings: bookings.length,
    activeBookings,
    cancelledBookings,
    totalHours: Math.round(totalHours * 100) / 100,
    totalEstimatedCost: Math.round(totalEstimatedCost * 100) / 100,
    byAgency: Array.from(byAgency.values()),
    byRole: Array.from(byRole.values()),
  };
}
