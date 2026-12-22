import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ADJUST_ATTENDANCE_LOG,
  CREATE_SHIFT_HANDOVER,
  GET_ATTENDANCE_LOGS,
  GET_SHIFT_HANDOVERS,
  GET_SHIFTS,
  GET_SL_RECONCILIATION,
} from "@repo/endpoints";
import type {
  AttendanceAdjustmentDTO,
  ShiftHandoverCreateDTO,
} from "@repo/schema";
import { makeAPICall } from "../../api";
import type { AttendanceLogItem, ShiftHandoverItem } from "../../types/rota";

export function useGetAttendanceLogsQuery(
  params: {
    branchId?: string;
    from?: string;
    to?: string;
    userId?: string;
    attendanceStatus?: string;
  } = {},
  options?: { enabled?: boolean },
) {
  const cleanParams: Record<string, string> = {};
  if (params.branchId) cleanParams.branchId = params.branchId;
  if (params.from) cleanParams.from = params.from;
  if (params.to) cleanParams.to = params.to;
  if (params.userId) cleanParams.userId = params.userId;
  if (params.attendanceStatus) {
    cleanParams.attendanceStatus = params.attendanceStatus;
  }

  return useQuery<AttendanceLogItem[]>({
    queryKey: [GET_ATTENDANCE_LOGS, cleanParams],
    queryFn: async () => {
      const data = await makeAPICall<AttendanceLogItem[]>(
        GET_ATTENDANCE_LOGS,
        {},
        cleanParams,
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: options?.enabled,
  });
}

export function useAdjustAttendanceLogMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      logId,
      data,
    }: {
      logId: string;
      data: AttendanceAdjustmentDTO;
    }) =>
      makeAPICall<AttendanceLogItem>(
        ADJUST_ATTENDANCE_LOG,
        data as unknown as Record<string, unknown>,
        {},
        { logId },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GET_ATTENDANCE_LOGS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
      queryClient.invalidateQueries({ queryKey: [GET_SL_RECONCILIATION] });
    },
  });
}

export function useGetShiftHandoversQuery(
  shiftId: string | undefined,
  options?: { enabled?: boolean },
) {
  return useQuery<ShiftHandoverItem[]>({
    queryKey: [GET_SHIFT_HANDOVERS, shiftId],
    queryFn: async () => {
      const data = await makeAPICall<ShiftHandoverItem[]>(
        GET_SHIFT_HANDOVERS,
        {},
        {},
        { id: shiftId ?? "" },
      );
      return Array.isArray(data) ? data : [];
    },
    enabled: Boolean(shiftId) && (options?.enabled ?? true),
  });
}

export function useCreateShiftHandoverMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      shiftId,
      data,
    }: {
      shiftId: string;
      data: ShiftHandoverCreateDTO;
    }) =>
      makeAPICall<ShiftHandoverItem>(
        CREATE_SHIFT_HANDOVER,
        data as unknown as Record<string, unknown>,
        {},
        { id: shiftId },
      ),
    onSuccess: (_res, variables) => {
      queryClient.invalidateQueries({
        queryKey: [GET_SHIFT_HANDOVERS, variables.shiftId],
      });
      queryClient.invalidateQueries({ queryKey: [GET_ATTENDANCE_LOGS] });
      queryClient.invalidateQueries({ queryKey: [GET_SHIFTS] });
    },
  });
}
