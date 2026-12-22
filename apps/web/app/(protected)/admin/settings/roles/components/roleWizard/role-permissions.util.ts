import {
  EMPTY_ROTA_PERMISSIONS,
  type CreateRoleDTO,
  type RolePermissions,
  type RotaPermission,
} from "@repo/schema";
import {
  ALL_GRANULAR_ACTION_IDS,
  ALL_ROTA_ACTION_IDS,
  MODULE_CONFIG,
} from "./AddRoleStep2";

export type AccessLevelLabel = "Full Access" | "Custom Access" | "No Access";

export interface RoleDialogFormValues {
  name: string;
  accessType: string;
  description: string;
  moduleLevels: Record<string, AccessLevelLabel>;
  granularPermissions: Record<string, string[]>;
}

const ALL_ROTA_PERMISSIONS: RotaPermission = {
  read: true,
  write: true,
  publish: true,
  delete: true,
  overrideCompliance: true,
  manageRequests: true,
  manageAgency: true,
  managePolicy: true,
};

function moduleLevelFromCrud(mod?: {
  read?: boolean;
  write?: boolean;
  delete?: boolean;
}): AccessLevelLabel {
  if (!mod || (!mod.read && !mod.write && !mod.delete)) return "No Access";
  if (mod.read && mod.write && mod.delete) return "Full Access";
  return "Custom Access";
}

const ROTA_KEYS: ReadonlyArray<keyof RotaPermission> = [
  "read",
  "write",
  "publish",
  "delete",
  "overrideCompliance",
  "manageRequests",
  "manageAgency",
  "managePolicy",
];

function rotaLevelAndActions(rota?: Partial<RotaPermission>): {
  level: AccessLevelLabel;
  actions: string[];
} {
  if (!rota) return { level: "No Access", actions: [] };
  const actions = ROTA_KEYS.filter((key) => rota[key] === true);
  if (actions.length === 0) return { level: "No Access", actions: [] };
  if (actions.length === ROTA_KEYS.length) {
    return { level: "Full Access", actions: [...ALL_ROTA_ACTION_IDS] };
  }
  return { level: "Custom Access", actions };
}

export function buildDefaultRoleFormValues(initial?: {
  name?: string;
  permissions?: Partial<RolePermissions>;
} | null): RoleDialogFormValues {
  if (!initial?.permissions) {
    return {
      name: initial?.name ?? "",
      accessType: "Custom Access",
      description: "",
      moduleLevels: {
        residents: "Custom Access",
        staff: "Custom Access",
        rota: "Custom Access",
        facilities: "Full Access",
        resources: "Full Access",
        reports: "Full Access",
        settings: "Full Access",
      },
      granularPermissions: Object.fromEntries(
        MODULE_CONFIG.map((m) => [
          m.id,
          m.id === "rota" ? ["read"] : [...ALL_GRANULAR_ACTION_IDS],
        ]),
      ),
    };
  }

  const p = initial.permissions;
  const rotaInit = rotaLevelAndActions(p.rota);
  const granular = Object.fromEntries(
    MODULE_CONFIG.map((m) => [m.id, [...ALL_GRANULAR_ACTION_IDS]]),
  );
  granular.rota = rotaInit.actions;

  return {
    name: initial.name ?? "",
    accessType: "Custom Access",
    description: "",
    moduleLevels: {
      residents: moduleLevelFromCrud(p.residents),
      staff: moduleLevelFromCrud(p.staff),
      rota: rotaInit.level,
      facilities: moduleLevelFromCrud(p.facilities),
      resources: moduleLevelFromCrud(p.payments),
      reports: moduleLevelFromCrud(p.dashboard),
      settings: moduleLevelFromCrud(p.settings),
    },
    granularPermissions: granular,
  };
}

export function computeRotaPermissions(
  level: string | undefined,
  actions: readonly string[],
): RotaPermission {
  if (level === "No Access") return { ...EMPTY_ROTA_PERMISSIONS };
  if (level === "Full Access") return { ...ALL_ROTA_PERMISSIONS };
  const has = (id: string) => actions.includes(id);
  const canRead = has("read") || has("view");
  if (!canRead) return { ...EMPTY_ROTA_PERMISSIONS };
  return {
    read: true,
    write: has("write"),
    publish: has("publish"),
    delete: has("delete"),
    overrideCompliance: has("overrideCompliance"),
    manageRequests: has("manageRequests"),
    manageAgency: has("manageAgency"),
    managePolicy: has("managePolicy"),
  };
}

export function buildRoleSubmitPayload(
  roleName: string,
  data: RoleDialogFormValues,
): CreateRoleDTO {
  const levels = data.moduleLevels ?? {};
  const rotaActions = data.granularPermissions?.rota ?? [];

  return {
    name: roleName,
    permissions: {
      dashboard: {
        read: levels.reports !== "No Access",
        write: levels.reports === "Full Access",
        delete: levels.reports === "Full Access",
      },
      residents: {
        read: levels.residents !== "No Access",
        write:
          levels.residents === "Full Access" ||
          levels.residents === "Custom Access",
        delete: levels.residents === "Full Access",
      },
      staff: {
        read: levels.staff !== "No Access",
        write:
          levels.staff === "Full Access" || levels.staff === "Custom Access",
        delete: levels.staff === "Full Access",
      },
      facilities: {
        read: levels.facilities !== "No Access",
        write:
          levels.facilities === "Full Access" ||
          levels.facilities === "Custom Access",
        delete: levels.facilities === "Full Access",
      },
      payments: {
        read: levels.resources !== "No Access",
        write: levels.resources === "Full Access",
        delete: levels.resources === "Full Access",
      },
      settings: {
        read: levels.settings !== "No Access",
        write: levels.settings === "Full Access",
        delete: levels.settings === "Full Access",
      },
      riskAssessments: {
        read: levels.residents !== "No Access",
        write: levels.residents !== "No Access",
        delete: levels.residents === "Full Access",
        approve: levels.residents === "Full Access",
        manageTemplates: levels.settings === "Full Access",
      },
      rota: computeRotaPermissions(levels.rota, rotaActions),
    },
  };
}
