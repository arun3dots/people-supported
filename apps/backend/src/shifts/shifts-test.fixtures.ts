export function configureDefaultShiftMocks(db: {
  rotaPeriod: { findFirst: unknown };
  branchRotaPolicy: { findFirst: unknown };
  branch: { findFirst: unknown };
  shiftRoleSlot: { create: unknown };
  openShiftOffer: { updateMany: unknown };
  agencyBooking: { updateMany: unknown };
  shiftAssignment: { updateMany: unknown };
}): void {
  (db.rotaPeriod.findFirst as jest.Mock).mockResolvedValue(null);
  (db.branchRotaPolicy.findFirst as jest.Mock).mockResolvedValue(null);
  (db.branch.findFirst as jest.Mock).mockResolvedValue({
    id: 'branch-1',
    careSetting: 'ResidentialCare',
  });
  (db.shiftRoleSlot.create as jest.Mock).mockResolvedValue({
    id: 'slot-1',
    shiftId: 'shift-1',
    slotStatus: 'Open',
    operationalRole: 'Carer',
    requiresNmcPin: false,
    requiresMedsCompetent: false,
    assignedResidentIds: [],
    assignedRoomIds: [],
  });
  (db.openShiftOffer.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
  (db.agencyBooking.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
  (db.shiftAssignment.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
}

export function buildOpenSlotFixture(startTime: Date, endTime: Date) {
  return {
    id: 'slot-1',
    tenantId: 'tenant-1',
    branchId: 'branch-1',
    shiftId: 'shift-1',
    operationalRole: 'Carer',
    slotStatus: 'Open',
    requiresNmcPin: false,
    requiresMedsCompetent: false,
    assignedResidentIds: [],
    assignedRoomIds: [],
    shift: {
      id: 'shift-1',
      startTime,
      endTime,
      status: 'Draft',
      shiftCategory: 'Standard',
      careType: 'PersonalCare',
      targetResidentIds: [],
      deletedAt: null,
      tenant: { name: 'Care Co' },
    },
  };
}

export function buildCompliantStaffFixture() {
  return {
    id: 'staff-1',
    fullName: 'Jane Carer',
    isActive: true,
    profile: {
      nmcPin: null,
      nmcPinExpiry: null,
      wtrOptOut: true,
      contractedHoursPerWeek: 37.5,
    },
    rightToWork: {
      rtwStatus: 'Verified',
      expiryDate: null,
      maxHoursPerWeek: null,
    },
    dbsCheck: { status: 'Clear', expiryDate: null },
    certifications: [],
    staffTrainings: [],
  };
}
