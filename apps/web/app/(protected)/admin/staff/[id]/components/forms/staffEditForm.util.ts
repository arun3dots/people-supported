import type { UpdateStaffDTO } from "@repo/schema";
import type { StaffMember } from "../../../../../../../lib/types/staff";

export function parseStaffNameParts(fullName?: string) {
  if (!fullName) return { firstName: "", middleName: "", lastName: "" };
  const parts = fullName.trim().split(/\s+/);
  const firstName = parts[0] || "";
  const lastName = parts.length > 1 ? parts[parts.length - 1] : "";
  const middleName = parts.length > 2 ? parts.slice(1, -1).join(" ") : "";
  return { firstName, middleName, lastName };
}

export function buildStaffEditDefaults(staff: StaffMember): UpdateStaffDTO {
  const parsed = parseStaffNameParts(staff.fullName);
  return {
    firstName: parsed.firstName,
    middleName: parsed.middleName,
    lastName: parsed.lastName,
    fullName: staff.fullName,
    email: staff.email,
    phone: staff.phoneNumber || "",
    address: staff.address || "",
    startDate: staff.startDate?.substring(0, 10) || "",
    dob: staff.dob?.substring(0, 10) || "",
    niNumber: staff.niNumber || "",
    dbsNumber: staff.dbsNumber || "",
    dbsExpiryDate: staff.dbsExpiryDate?.substring(0, 10) || "",
    roleId: staff.role?.id || "",
    department: staff.department || "",
    contractType: staff.contractType ?? null,
    nmcPin: staff.nmcPin ?? "",
    nmcPinExpiry: staff.nmcPinExpiry?.substring(0, 10) || null,
    nmcRevalidationDate: staff.nmcRevalidationDate?.substring(0, 10) || null,
    wtrOptOut: Boolean(staff.wtrOptOut),
    isBankStaff: Boolean(staff.isBankStaff),
    defaultOperationalRole: staff.defaultOperationalRole ?? null,
    isDriver: Boolean(staff.isDriver),
  };
}

export function buildStaffEditPayload(params: {
  data: UpdateStaffDTO;
  staff: StaffMember;
  contractedHoursRaw: string;
  kin: { name: string; relation: string; phone: string; email: string };
}): UpdateStaffDTO {
  const { data, staff, contractedHoursRaw, kin } = params;
  const constructedFullName =
    [data.firstName, data.middleName, data.lastName]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    data.fullName ||
    staff.fullName;

  const hasKinInfo = Boolean(kin.name || kin.relation || kin.phone || kin.email);
  const emergencyContacts = hasKinInfo
    ? [
        {
          name: kin.name || undefined,
          relation: kin.relation || undefined,
          phone: kin.phone || undefined,
          email: kin.email || undefined,
        },
      ]
    : undefined;

  const parsedHours =
    contractedHoursRaw.trim() === ""
      ? null
      : Number(contractedHoursRaw.trim());

  return {
    fullName: constructedFullName,
    email: data.email || undefined,
    phone: data.phone || undefined,
    address: data.address || undefined,
    dob: data.dob || undefined,
    startDate: data.startDate || undefined,
    niNumber: data.niNumber || undefined,
    dbsNumber: data.dbsNumber || undefined,
    dbsExpiryDate: data.dbsExpiryDate || undefined,
    roleId: data.roleId || undefined,
    department: data.department || undefined,
    contractType: data.contractType ?? null,
    contractedHoursPerWeek:
      parsedHours !== null && Number.isFinite(parsedHours) ? parsedHours : null,
    nmcPin: data.nmcPin?.trim() ? data.nmcPin.trim().toUpperCase() : null,
    nmcPinExpiry: data.nmcPinExpiry || null,
    nmcRevalidationDate: data.nmcRevalidationDate || null,
    wtrOptOut: Boolean(data.wtrOptOut),
    isBankStaff: Boolean(data.isBankStaff),
    defaultOperationalRole: data.defaultOperationalRole ?? null,
    isDriver: Boolean(data.isDriver),
    emergencyContacts,
  };
}
