import { EndpointDetails } from "../types";

// Branch Rota Policy & Care Setting
export const GET_ROTA_POLICY = "GET_ROTA_POLICY";
export const UPDATE_ROTA_POLICY = "UPDATE_ROTA_POLICY";
export const UPDATE_BRANCH_CARE_SETTING = "UPDATE_BRANCH_CARE_SETTING";
export const UPDATE_WING_CARE_SETTING = "UPDATE_WING_CARE_SETTING";

// Rota Periods
export const GET_ROTA_PERIODS = "GET_ROTA_PERIODS";
export const PUBLISH_ROTA_PERIOD = "PUBLISH_ROTA_PERIOD";
export const LOCK_ROTA_PERIOD = "LOCK_ROTA_PERIOD";
export const UNLOCK_ROTA_PERIOD = "UNLOCK_ROTA_PERIOD";

// Safe-Staffing Rules & Gaps
export const GET_SAFE_STAFFING_RULES = "GET_SAFE_STAFFING_RULES";
export const CREATE_SAFE_STAFFING_RULE = "CREATE_SAFE_STAFFING_RULE";
export const UPDATE_SAFE_STAFFING_RULE = "UPDATE_SAFE_STAFFING_RULE";
export const DELETE_SAFE_STAFFING_RULE = "DELETE_SAFE_STAFFING_RULE";
export const GET_SAFE_STAFFING_GAPS = "GET_SAFE_STAFFING_GAPS";

// Rolling Patterns
export const GET_ROTA_PATTERNS = "GET_ROTA_PATTERNS";
export const CREATE_ROTA_PATTERN = "CREATE_ROTA_PATTERN";
export const UPDATE_ROTA_PATTERN = "UPDATE_ROTA_PATTERN";
export const DELETE_ROTA_PATTERN = "DELETE_ROTA_PATTERN";
export const PREVIEW_ROTA_PATTERN = "PREVIEW_ROTA_PATTERN";
export const APPLY_ROTA_PATTERN = "APPLY_ROTA_PATTERN";

// Shift Role Slots & Compliance Pre-Check
export const ASSIGN_SHIFT_SLOT = "ASSIGN_SHIFT_SLOT";
export const UNASSIGN_SHIFT_SLOT = "UNASSIGN_SHIFT_SLOT";
export const REOPEN_SHIFT_SLOT = "REOPEN_SHIFT_SLOT";
export const PRECHECK_SHIFT_COMPLIANCE = "PRECHECK_SHIFT_COMPLIANCE";

// Open Shift Offers (Module 1)
export const GET_OPEN_SHIFT_OFFERS = "GET_OPEN_SHIFT_OFFERS";
export const GET_ELIGIBLE_OPEN_SHIFTS = "GET_ELIGIBLE_OPEN_SHIFTS";
export const CREATE_OPEN_SHIFT_OFFER = "CREATE_OPEN_SHIFT_OFFER";
export const CLAIM_OPEN_SHIFT_OFFER = "CLAIM_OPEN_SHIFT_OFFER";
export const REVIEW_OPEN_SHIFT_OFFER = "REVIEW_OPEN_SHIFT_OFFER";
export const WITHDRAW_OPEN_SHIFT_OFFER = "WITHDRAW_OPEN_SHIFT_OFFER";

// Agency Bookings (Module 1)
export const GET_AGENCY_BOOKINGS = "GET_AGENCY_BOOKINGS";
export const CREATE_AGENCY_BOOKING = "CREATE_AGENCY_BOOKING";
export const UPDATE_AGENCY_BOOKING = "UPDATE_AGENCY_BOOKING";
export const CANCEL_AGENCY_BOOKING = "CANCEL_AGENCY_BOOKING";
export const GET_AGENCY_SUMMARY = "GET_AGENCY_SUMMARY";

// Staff Availability & Shift Swaps (Module 2)
export const GET_STAFF_AVAILABILITY = "GET_STAFF_AVAILABILITY";
export const CREATE_STAFF_AVAILABILITY = "CREATE_STAFF_AVAILABILITY";
export const BULK_UPSERT_STAFF_AVAILABILITY = "BULK_UPSERT_STAFF_AVAILABILITY";
export const DELETE_STAFF_AVAILABILITY = "DELETE_STAFF_AVAILABILITY";
export const GET_SHIFT_SWAPS = "GET_SHIFT_SWAPS";
export const CREATE_SHIFT_SWAP = "CREATE_SHIFT_SWAP";
export const RESPOND_SHIFT_SWAP_PEER = "RESPOND_SHIFT_SWAP_PEER";
export const REVIEW_SHIFT_SWAP_MANAGER = "REVIEW_SHIFT_SWAP_MANAGER";
export const CANCEL_SHIFT_SWAP = "CANCEL_SHIFT_SWAP";

// Attendance Adjustments & Multi-Record Handovers
export const GET_ATTENDANCE_LOGS = "GET_ATTENDANCE_LOGS";
export const ADJUST_ATTENDANCE_LOG = "ADJUST_ATTENDANCE_LOG";
export const GET_SHIFT_HANDOVERS = "GET_SHIFT_HANDOVERS";
export const CREATE_SHIFT_HANDOVER = "CREATE_SHIFT_HANDOVER";

// Supported Living Commissioned Hours & Reconciliation (Module 4)
export const GET_COMMISSIONED_BUDGETS = "GET_COMMISSIONED_BUDGETS";
export const CREATE_COMMISSIONED_BUDGET = "CREATE_COMMISSIONED_BUDGET";
export const UPDATE_COMMISSIONED_BUDGET = "UPDATE_COMMISSIONED_BUDGET";
export const DELETE_COMMISSIONED_BUDGET = "DELETE_COMMISSIONED_BUDGET";
export const GET_SL_RECONCILIATION = "GET_SL_RECONCILIATION";
export const EXPORT_SL_RECONCILIATION = "EXPORT_SL_RECONCILIATION";

export const rotaExtensionEndpoints: EndpointDetails = {
  [GET_ROTA_POLICY]: { requestType: "GET", endpoint: "/shifts/policy" },
  [UPDATE_ROTA_POLICY]: { requestType: "PATCH", endpoint: "/shifts/policy" },
  [UPDATE_BRANCH_CARE_SETTING]: {
    requestType: "PATCH",
    endpoint: "/shifts/policy/branch-setting",
  },
  [UPDATE_WING_CARE_SETTING]: {
    requestType: "PATCH",
    endpoint: "/shifts/policy/wings/[id]/setting",
  },
  [GET_ROTA_PERIODS]: { requestType: "GET", endpoint: "/shifts/periods" },
  [PUBLISH_ROTA_PERIOD]: {
    requestType: "POST",
    endpoint: "/shifts/periods/publish",
  },
  [LOCK_ROTA_PERIOD]: { requestType: "POST", endpoint: "/shifts/periods/lock" },
  [UNLOCK_ROTA_PERIOD]: {
    requestType: "POST",
    endpoint: "/shifts/periods/unlock",
  },
  [GET_SAFE_STAFFING_RULES]: {
    requestType: "GET",
    endpoint: "/shifts/safe-staffing/rules",
  },
  [CREATE_SAFE_STAFFING_RULE]: {
    requestType: "POST",
    endpoint: "/shifts/safe-staffing/rules",
  },
  [UPDATE_SAFE_STAFFING_RULE]: {
    requestType: "PATCH",
    endpoint: "/shifts/safe-staffing/rules/[id]",
  },
  [DELETE_SAFE_STAFFING_RULE]: {
    requestType: "DELETE",
    endpoint: "/shifts/safe-staffing/rules/[id]",
  },
  [GET_SAFE_STAFFING_GAPS]: {
    requestType: "GET",
    endpoint: "/shifts/safe-staffing/gaps",
  },
  [GET_ROTA_PATTERNS]: { requestType: "GET", endpoint: "/shifts/patterns" },
  [CREATE_ROTA_PATTERN]: { requestType: "POST", endpoint: "/shifts/patterns" },
  [UPDATE_ROTA_PATTERN]: {
    requestType: "PATCH",
    endpoint: "/shifts/patterns/[id]",
  },
  [DELETE_ROTA_PATTERN]: {
    requestType: "DELETE",
    endpoint: "/shifts/patterns/[id]",
  },
  [PREVIEW_ROTA_PATTERN]: {
    requestType: "POST",
    endpoint: "/shifts/patterns/[id]/preview",
  },
  [APPLY_ROTA_PATTERN]: {
    requestType: "POST",
    endpoint: "/shifts/patterns/[id]/apply",
  },
  [ASSIGN_SHIFT_SLOT]: {
    requestType: "POST",
    endpoint: "/shifts/slots/[slotId]/assign",
  },
  [UNASSIGN_SHIFT_SLOT]: {
    requestType: "POST",
    endpoint: "/shifts/slots/[slotId]/unassign",
  },
  [REOPEN_SHIFT_SLOT]: {
    requestType: "POST",
    endpoint: "/shifts/slots/[slotId]/reopen",
  },
  [PRECHECK_SHIFT_COMPLIANCE]: {
    requestType: "POST",
    endpoint: "/shifts/compliance/precheck",
  },
  [GET_OPEN_SHIFT_OFFERS]: {
    requestType: "GET",
    endpoint: "/shifts/open-offers",
  },
  [GET_ELIGIBLE_OPEN_SHIFTS]: {
    requestType: "GET",
    endpoint: "/shifts/open-offers/eligible",
  },
  [CREATE_OPEN_SHIFT_OFFER]: {
    requestType: "POST",
    endpoint: "/shifts/open-offers",
  },
  [CLAIM_OPEN_SHIFT_OFFER]: {
    requestType: "POST",
    endpoint: "/shifts/open-offers/[id]/claim",
  },
  [REVIEW_OPEN_SHIFT_OFFER]: {
    requestType: "PATCH",
    endpoint: "/shifts/open-offers/[id]/review",
  },
  [WITHDRAW_OPEN_SHIFT_OFFER]: {
    requestType: "DELETE",
    endpoint: "/shifts/open-offers/[id]",
  },
  [GET_AGENCY_BOOKINGS]: {
    requestType: "GET",
    endpoint: "/shifts/agency-bookings",
  },
  [CREATE_AGENCY_BOOKING]: {
    requestType: "POST",
    endpoint: "/shifts/slots/[slotId]/agency-booking",
  },
  [UPDATE_AGENCY_BOOKING]: {
    requestType: "PATCH",
    endpoint: "/shifts/agency-bookings/[id]",
  },
  [CANCEL_AGENCY_BOOKING]: {
    requestType: "POST",
    endpoint: "/shifts/agency-bookings/[id]/cancel",
  },
  [GET_AGENCY_SUMMARY]: {
    requestType: "GET",
    endpoint: "/shifts/agency-bookings/summary",
  },
  [GET_STAFF_AVAILABILITY]: {
    requestType: "GET",
    endpoint: "/staff-availability",
  },
  [CREATE_STAFF_AVAILABILITY]: {
    requestType: "POST",
    endpoint: "/staff-availability",
  },
  [BULK_UPSERT_STAFF_AVAILABILITY]: {
    requestType: "PUT",
    endpoint: "/staff-availability/bulk",
  },
  [DELETE_STAFF_AVAILABILITY]: {
    requestType: "DELETE",
    endpoint: "/staff-availability/[id]",
  },
  [GET_SHIFT_SWAPS]: { requestType: "GET", endpoint: "/shift-swaps" },
  [CREATE_SHIFT_SWAP]: { requestType: "POST", endpoint: "/shift-swaps" },
  [RESPOND_SHIFT_SWAP_PEER]: {
    requestType: "PATCH",
    endpoint: "/shift-swaps/[id]/peer-response",
  },
  [REVIEW_SHIFT_SWAP_MANAGER]: {
    requestType: "PATCH",
    endpoint: "/shift-swaps/[id]/review",
  },
  [CANCEL_SHIFT_SWAP]: {
    requestType: "POST",
    endpoint: "/shift-swaps/[id]/cancel",
  },
  [GET_ATTENDANCE_LOGS]: { requestType: "GET", endpoint: "/shifts/attendance" },
  [ADJUST_ATTENDANCE_LOG]: {
    requestType: "PATCH",
    endpoint: "/shifts/attendance/[logId]",
  },
  [GET_SHIFT_HANDOVERS]: {
    requestType: "GET",
    endpoint: "/shifts/[id]/handovers",
  },
  [CREATE_SHIFT_HANDOVER]: {
    requestType: "POST",
    endpoint: "/shifts/[id]/handovers",
  },
  [GET_COMMISSIONED_BUDGETS]: {
    requestType: "GET",
    endpoint: "/shifts/reconciliation/budgets",
  },
  [CREATE_COMMISSIONED_BUDGET]: {
    requestType: "POST",
    endpoint: "/shifts/reconciliation/budgets",
  },
  [UPDATE_COMMISSIONED_BUDGET]: {
    requestType: "PATCH",
    endpoint: "/shifts/reconciliation/budgets/[id]",
  },
  [DELETE_COMMISSIONED_BUDGET]: {
    requestType: "DELETE",
    endpoint: "/shifts/reconciliation/budgets/[id]",
  },
  [GET_SL_RECONCILIATION]: {
    requestType: "GET",
    endpoint: "/shifts/reconciliation/supported-living",
  },
  [EXPORT_SL_RECONCILIATION]: {
    requestType: "GET",
    endpoint: "/shifts/reconciliation/supported-living/export",
  },
};
