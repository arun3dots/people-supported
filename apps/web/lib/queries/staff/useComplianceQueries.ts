import { useQuery, type UseQueryOptions } from "@tanstack/react-query";
import {
  GET_COMPLIANCE_SIGNED_URL,
  GET_STAFF_CERTIFICATIONS,
  GET_STAFF_COMPLIANCE,
  GET_STAFF_DBS,
  GET_STAFF_HEALTH,
  GET_STAFF_IMMUNISATIONS,
  GET_STAFF_RTW,
} from "@repo/endpoints";
import { makeAPICall } from "../../api";
import type {
  CertificationRecord,
  DbsRecord,
  FullComplianceData,
  HealthRecord,
  ImmunisationRecord,
  RtwRecord,
} from "./useComplianceTypes";

export * from "./useComplianceTypes";
export * from "./useComplianceMutations";

export async function getComplianceSignedUrl(
  staffId: string,
  path: string,
): Promise<string> {
  const res = await makeAPICall<{ url: string }>(
    GET_COMPLIANCE_SIGNED_URL,
    {},
    { path },
    { id: staffId },
  );
  return res.url;
}

export function useGetStaffComplianceQuery(
  staffId: string,
  options?: Partial<UseQueryOptions<FullComplianceData>>,
) {
  return useQuery({
    queryKey: [GET_STAFF_COMPLIANCE, staffId],
    queryFn: () =>
      makeAPICall<FullComplianceData>(
        GET_STAFF_COMPLIANCE,
        {},
        {},
        { id: staffId },
      ),
    ...options,
  });
}

export function useGetStaffRtwQuery(
  staffId: string,
  options?: Partial<UseQueryOptions<RtwRecord | null>>,
) {
  return useQuery({
    queryKey: [GET_STAFF_RTW, staffId],
    queryFn: () =>
      makeAPICall<RtwRecord | null>(GET_STAFF_RTW, {}, {}, { id: staffId }),
    ...options,
  });
}

export function useGetStaffDbsQuery(
  staffId: string,
  options?: Partial<UseQueryOptions<DbsRecord | null>>,
) {
  return useQuery({
    queryKey: [GET_STAFF_DBS, staffId],
    queryFn: () =>
      makeAPICall<DbsRecord | null>(GET_STAFF_DBS, {}, {}, { id: staffId }),
    ...options,
  });
}

export function useGetStaffCertificationsQuery(
  staffId: string,
  options?: Partial<UseQueryOptions<CertificationRecord[]>>,
) {
  return useQuery({
    queryKey: [GET_STAFF_CERTIFICATIONS, staffId],
    queryFn: () =>
      makeAPICall<CertificationRecord[]>(
        GET_STAFF_CERTIFICATIONS,
        {},
        {},
        { id: staffId },
      ),
    ...options,
  });
}

export function useGetStaffHealthQuery(
  staffId: string,
  options?: Partial<UseQueryOptions<HealthRecord | null>>,
) {
  return useQuery({
    queryKey: [GET_STAFF_HEALTH, staffId],
    queryFn: () =>
      makeAPICall<HealthRecord | null>(
        GET_STAFF_HEALTH,
        {},
        {},
        { id: staffId },
      ),
    ...options,
  });
}

export function useGetStaffImmunisationsQuery(
  staffId: string,
  options?: Partial<UseQueryOptions<ImmunisationRecord[]>>,
) {
  return useQuery({
    queryKey: [GET_STAFF_IMMUNISATIONS, staffId],
    queryFn: () =>
      makeAPICall<ImmunisationRecord[]>(
        GET_STAFF_IMMUNISATIONS,
        {},
        {},
        { id: staffId },
      ),
    ...options,
  });
}
