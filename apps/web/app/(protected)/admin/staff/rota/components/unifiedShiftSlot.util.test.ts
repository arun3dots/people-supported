import { describe, expect, it } from "vitest";
import {
  buildInitialSlots,
  buildShiftMutationPayload,
} from "./unifiedShiftSlot.util";
import { buildStaffEditPayload } from "../../[id]/components/forms/staffEditForm.util";
import {
  countLeaveRequestStatuses,
  normalizeLeaveStatus,
} from "../../requests/components/leaveRequestExport.util";
import type { LeaveRequestItem } from "../../../../../../lib/queries/shifts";
import type { StaffMember } from "../../../../../../lib/types/staff";

describe("Phase 7 Rota & Staff Portal Utilities", () => {
  it("builds 2 initial slots for TwoToOne prefill and flags NMC PIN for RN", () => {
    const twoToOne = buildInitialSlots(
      null,
      { shiftCategory: "TwoToOne", staffId: "u-1" },
      "SupportWorker",
    );
    expect(twoToOne).toHaveLength(2);
    expect(twoToOne[0]?.assignedUserId).toBe("u-1");
    expect(twoToOne[1]?.assignedUserId).toBe("");

    const rn = buildInitialSlots(null, null, "NurseInCharge");
    expect(rn).toHaveLength(1);
    expect(rn[0]?.isNurseInCharge).toBe(true);
    expect(rn[0]?.requiresNmcPin).toBe(true);
  });

  it("produces DST-safe UK UTC windows for Spring Forward (11h) and Fall Back (13h) night shifts", () => {
    const springPayload = buildShiftMutationPayload({
      ukDateKey: "2026-03-28",
      startHHMM: "20:00",
      endHHMM: "08:00",
      shiftCategory: "NursingFloor",
      shiftBand: "Night",
      wingId: "wing-1",
      schemeId: "none",
      selectedResidentIds: [],
      breakMins: "30",
      isBreakPaid: false,
      status: "Draft",
      notes: "Night RN cover",
      overrideReason: "",
      slots: buildInitialSlots(null, { staffId: "rn-1" }, "NurseInCharge"),
    });
    const springHours =
      (new Date(springPayload.endTime).getTime() -
        new Date(springPayload.startTime).getTime()) /
      3_600_000;
    expect(springHours).toBe(11);
    expect(springPayload.overrideReason).toBeNull();
    expect(springPayload.isSleepIn).toBe(false);

    const fallPayload = buildShiftMutationPayload({
      ukDateKey: "2026-10-24",
      startHHMM: "20:00",
      endHHMM: "08:00",
      shiftCategory: "SleepIn",
      shiftBand: "SleepIn",
      wingId: "none",
      schemeId: "scheme-1",
      selectedResidentIds: ["res-1"],
      breakMins: "0",
      isBreakPaid: false,
      status: "Published",
      notes: "",
      overrideReason: "  Approved by Registered Manager  ",
      slots: buildInitialSlots(null, null, "SupportWorker"),
    });
    const fallHours =
      (new Date(fallPayload.endTime).getTime() -
        new Date(fallPayload.startTime).getTime()) /
      3_600_000;
    expect(fallHours).toBe(13);
    expect(fallPayload.isSleepIn).toBe(true);
    expect(fallPayload.overrideReason).toBe("Approved by Registered Manager");
    expect(fallPayload.wingId).toBeNull();
    expect(fallPayload.schemeId).toBe("scheme-1");
  });

  it("sends null (never empty string) when clearing contractedHoursPerWeek and normalizes NMC PIN", () => {
    const staff = {
      id: "st-1",
      fullName: "Jane Doe",
      email: "jane@example.com",
    } as StaffMember;

    const cleared = buildStaffEditPayload({
      data: {
        firstName: "Jane",
        lastName: "Doe",
        nmcPin: " 21a1234e ",
        wtrOptOut: true,
        isBankStaff: true,
        isDriver: false,
        defaultOperationalRole: "RegisteredNurse",
      },
      staff,
      contractedHoursRaw: "   ",
      kin: { name: "", relation: "", phone: "", email: "" },
    });

    expect(cleared.contractedHoursPerWeek).toBeNull();
    expect(cleared.nmcPin).toBe("21A1234E");
    expect(cleared.wtrOptOut).toBe(true);
    expect(cleared.isBankStaff).toBe(true);
    expect(cleared.defaultOperationalRole).toBe("RegisteredNurse");

    const numeric = buildStaffEditPayload({
      data: { firstName: "Jane", lastName: "Doe", nmcPin: "   " },
      staff,
      contractedHoursRaw: "37.5",
      kin: { name: "", relation: "", phone: "", email: "" },
    });
    expect(numeric.contractedHoursPerWeek).toBe(37.5);
    expect(numeric.nmcPin).toBeNull();
  });

  it("normalizes legacy Rejected leave status to Declined for admin request filters", () => {
    expect(normalizeLeaveStatus("Rejected")).toBe("Declined");
    expect(normalizeLeaveStatus("Declined")).toBe("Declined");
    expect(normalizeLeaveStatus("Approved")).toBe("Approved");

    const counts = countLeaveRequestStatuses([
      { id: "1", status: "Pending" },
      { id: "2", status: "Approved" },
      { id: "3", status: "Rejected" },
      { id: "4", status: "Declined" },
      { id: "5", status: "Cancelled" },
    ] as LeaveRequestItem[]);

    expect(counts).toEqual({
      pending: 1,
      approved: 1,
      declined: 2,
      cancelled: 1,
      all: 5,
    });
  });

  it("preserves AgencyBooked slot status, agency worker name, and threads branchId into payload", () => {
    const slots = buildInitialSlots(
      {
        id: "sh-1",
        startTime: "2026-06-20T07:00:00Z",
        endTime: "2026-06-20T19:00:00Z",
        slots: [
          {
            id: "slot-ag-1",
            operationalRole: "NurseInCharge",
            slotIndex: 0,
            slotStatus: "AgencyBooked",
            isNurseInCharge: true,
            isShiftLeader: true,
            isSupernumerary: false,
            requiresNmcPin: true,
            requiresMedsCompetent: true,
            assignedUserId: null,
            agencyBookings: [{ workerName: "RN Agency Cover" }],
          },
        ],
      } as never,
      null,
      "NurseInCharge",
    );

    expect(slots).toHaveLength(1);
    expect(slots[0]?.slotStatus).toBe("AgencyBooked");
    expect(slots[0]?.agencyWorkerName).toBe("RN Agency Cover");

    const payload = buildShiftMutationPayload({
      ukDateKey: "2026-06-20",
      startHHMM: "07:00",
      endHHMM: "19:00",
      shiftCategory: "NursingFloor",
      shiftBand: "LongDay",
      branchId: "branch-42",
      wingId: "wing-1",
      schemeId: "none",
      selectedResidentIds: [],
      breakMins: "30",
      isBreakPaid: false,
      status: "Published",
      notes: "",
      overrideReason: "",
      slots,
    });

    expect(payload.branchId).toBe("branch-42");
    expect(payload.slots?.[0]?.id).toBe("slot-ag-1");
    expect(payload.slots?.[0]?.slotStatus).toBe("AgencyBooked");
  });
});
