import {
  useMutation,
  useQueryClient,
  type UseMutationOptions,
} from "@tanstack/react-query";
import {
  CREATE_STAFF_CERTIFICATION,
  CREATE_STAFF_IMMUNISATION,
  DELETE_STAFF_CERTIFICATION,
  DELETE_STAFF_IMMUNISATION,
  GET_STAFF,
  GET_STAFF_CERTIFICATIONS,
  GET_STAFF_COMPLIANCE,
  GET_STAFF_DBS,
  GET_STAFF_HEALTH,
  GET_STAFF_IMMUNISATIONS,
  GET_STAFF_MEMBER,
  GET_STAFF_RTW,
  UPDATE_STAFF_CERTIFICATION,
  UPDATE_STAFF_IMMUNISATION,
  UPLOAD_COMPLIANCE_DOCUMENT,
  UPSERT_STAFF_DBS,
  UPSERT_STAFF_HEALTH,
  UPSERT_STAFF_RTW,
} from "@repo/endpoints";
import { makeAPICall } from "../../api";
import type {
  CertificationRecord,
  ComplianceMutationPayload,
  DbsRecord,
  HealthRecord,
  ImmunisationRecord,
  RtwRecord,
  UploadComplianceDocPayload,
  UploadComplianceDocResult,
} from "./useComplianceTypes";

function invalidateComplianceKeys(
  qc: ReturnType<typeof useQueryClient>,
  staffId: string,
  extraKey?: string,
) {
  if (extraKey) qc.invalidateQueries({ queryKey: [extraKey, staffId] });
  qc.invalidateQueries({ queryKey: [GET_STAFF_COMPLIANCE, staffId] });
  qc.invalidateQueries({ queryKey: [GET_STAFF_MEMBER, staffId] });
  qc.invalidateQueries({ queryKey: [GET_STAFF] });
}

export function useUpsertRtwMutation(
  staffId: string,
  options?: UseMutationOptions<RtwRecord, Error, ComplianceMutationPayload>,
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: (payload: ComplianceMutationPayload) =>
      makeAPICall<RtwRecord>(UPSERT_STAFF_RTW, payload, {}, { id: staffId }),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidateComplianceKeys(qc, staffId, GET_STAFF_RTW);
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useUpsertDbsMutation(
  staffId: string,
  options?: UseMutationOptions<DbsRecord, Error, ComplianceMutationPayload>,
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: (payload: ComplianceMutationPayload) =>
      makeAPICall<DbsRecord>(UPSERT_STAFF_DBS, payload, {}, { id: staffId }),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidateComplianceKeys(qc, staffId, GET_STAFF_DBS);
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useCreateCertificationMutation(
  staffId: string,
  options?: UseMutationOptions<
    CertificationRecord,
    Error,
    ComplianceMutationPayload
  >,
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: (payload: ComplianceMutationPayload) =>
      makeAPICall<CertificationRecord>(
        CREATE_STAFF_CERTIFICATION,
        payload,
        {},
        { id: staffId },
      ),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidateComplianceKeys(qc, staffId, GET_STAFF_CERTIFICATIONS);
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useUpdateCertificationMutation(
  staffId: string,
  options?: UseMutationOptions<
    CertificationRecord,
    Error,
    { certId: string; data: ComplianceMutationPayload }
  >,
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: ({
      certId,
      data,
    }: {
      certId: string;
      data: ComplianceMutationPayload;
    }) =>
      makeAPICall<CertificationRecord>(
        UPDATE_STAFF_CERTIFICATION,
        data,
        {},
        { id: staffId, certId },
      ),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidateComplianceKeys(qc, staffId, GET_STAFF_CERTIFICATIONS);
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useDeleteCertificationMutation(
  staffId: string,
  options?: UseMutationOptions<void, Error, string>,
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: (certId: string) =>
      makeAPICall<void>(
        DELETE_STAFF_CERTIFICATION,
        {},
        {},
        { id: staffId, certId },
      ),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidateComplianceKeys(qc, staffId, GET_STAFF_CERTIFICATIONS);
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useUpsertHealthMutation(
  staffId: string,
  options?: UseMutationOptions<HealthRecord, Error, ComplianceMutationPayload>,
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: (payload: ComplianceMutationPayload) =>
      makeAPICall<HealthRecord>(
        UPSERT_STAFF_HEALTH,
        payload,
        {},
        { id: staffId },
      ),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidateComplianceKeys(qc, staffId, GET_STAFF_HEALTH);
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useCreateImmunisationMutation(
  staffId: string,
  options?: UseMutationOptions<
    ImmunisationRecord,
    Error,
    ComplianceMutationPayload
  >,
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: (payload: ComplianceMutationPayload) =>
      makeAPICall<ImmunisationRecord>(
        CREATE_STAFF_IMMUNISATION,
        payload,
        {},
        { id: staffId },
      ),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidateComplianceKeys(qc, staffId, GET_STAFF_IMMUNISATIONS);
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useUpdateImmunisationMutation(
  staffId: string,
  options?: UseMutationOptions<
    ImmunisationRecord,
    Error,
    { immId: string; data: ComplianceMutationPayload }
  >,
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: ({
      immId,
      data,
    }: {
      immId: string;
      data: ComplianceMutationPayload;
    }) =>
      makeAPICall<ImmunisationRecord>(
        UPDATE_STAFF_IMMUNISATION,
        data,
        {},
        { id: staffId, immId },
      ),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidateComplianceKeys(qc, staffId, GET_STAFF_IMMUNISATIONS);
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useDeleteImmunisationMutation(
  staffId: string,
  options?: UseMutationOptions<void, Error, string>,
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: (immId: string) =>
      makeAPICall<void>(
        DELETE_STAFF_IMMUNISATION,
        {},
        {},
        { id: staffId, immId },
      ),
    onSuccess: (data, variables, onMutateResult, context) => {
      invalidateComplianceKeys(qc, staffId, GET_STAFF_IMMUNISATIONS);
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useUploadComplianceDocumentMutation(
  staffId: string,
  options?: UseMutationOptions<
    UploadComplianceDocResult,
    Error,
    UploadComplianceDocPayload
  >,
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: ({ file, domain, certId }: UploadComplianceDocPayload) => {
      const formData = new FormData();
      formData.append("file", file);
      const params: Record<string, string | number | boolean> = { domain };
      if (certId) params.certId = certId;
      return makeAPICall<UploadComplianceDocResult>(
        UPLOAD_COMPLIANCE_DOCUMENT,
        formData,
        params,
        { id: staffId },
      );
    },
    onSuccess: (data, variables, onMutateResult, context) => {
      qc.invalidateQueries({ queryKey: [GET_STAFF_RTW, staffId] });
      qc.invalidateQueries({ queryKey: [GET_STAFF_DBS, staffId] });
      qc.invalidateQueries({ queryKey: [GET_STAFF_CERTIFICATIONS, staffId] });
      qc.invalidateQueries({ queryKey: [GET_STAFF_HEALTH, staffId] });
      invalidateComplianceKeys(qc, staffId);
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}
