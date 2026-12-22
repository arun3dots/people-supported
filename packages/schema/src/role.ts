import { z } from "zod";

export const modulePermissionSchema = z.object({
  read: z.boolean(),
  write: z.boolean(),
  delete: z.boolean(),
});

// Risk-assessments permission has two extra actions beyond the standard CRUD:
//   - approve: transition Draft / PendingReview into Active
//   - manageTemplates: CRUD on the tenant-level template library
export const riskAssessmentPermissionSchema = z.object({
  read: z.boolean(),
  write: z.boolean(),
  delete: z.boolean(),
  approve: z.boolean(),
  manageTemplates: z.boolean(),
});

// Multi-setting Rota module permissions (8 compact keys).
// Staff self-actions (viewing own published rota, clocking in/out, submitting
// leave/availability/swaps, claiming open shifts) remain permitted to
// authenticated tenant staff scoped strictly to req.user.userId.
export const rotaPermissionSchema = z.object({
  read: z.boolean(),
  write: z.boolean(),
  publish: z.boolean(),
  delete: z.boolean(),
  overrideCompliance: z.boolean(),
  manageRequests: z.boolean(),
  manageAgency: z.boolean(),
  managePolicy: z.boolean(),
});

export type RotaPermission = z.infer<typeof rotaPermissionSchema>;

export const EMPTY_ROTA_PERMISSIONS: RotaPermission = {
  read: false,
  write: false,
  publish: false,
  delete: false,
  overrideCompliance: false,
  manageRequests: false,
  manageAgency: false,
  managePolicy: false,
};

export const rolePermissionsSchema = z.object({
  dashboard: modulePermissionSchema,
  residents: modulePermissionSchema,
  staff: modulePermissionSchema,
  facilities: modulePermissionSchema,
  payments: modulePermissionSchema,
  settings: modulePermissionSchema,
  riskAssessments: riskAssessmentPermissionSchema,
  // Defaulted so legacy JWT/DB JSON parses without a `rota` key never fail
  // safeParse and collapse the entire permission tree to EMPTY_ROLE_PERMISSIONS.
  rota: rotaPermissionSchema.default(EMPTY_ROTA_PERMISSIONS),
});

export const createRoleSchema = z.object({
  name: z.string().min(2, "Role name is required"),
  permissions: rolePermissionsSchema,
});

export const updateRoleSchema = createRoleSchema.partial();

export type RolePermissions = z.infer<typeof rolePermissionsSchema>;
export type ModulePermission = z.infer<typeof modulePermissionSchema>;
export type RiskAssessmentPermission = z.infer<
  typeof riskAssessmentPermissionSchema
>;
export type CreateRoleDTO = z.infer<typeof createRoleSchema>;
export type UpdateRoleDTO = z.infer<typeof updateRoleSchema>;

// Default zero-permission shape — useful for both BE fall-through and FE form defaults.
export const EMPTY_ROLE_PERMISSIONS: RolePermissions = {
  dashboard: { read: false, write: false, delete: false },
  residents: { read: false, write: false, delete: false },
  staff: { read: false, write: false, delete: false },
  facilities: { read: false, write: false, delete: false },
  payments: { read: false, write: false, delete: false },
  settings: { read: false, write: false, delete: false },
  riskAssessments: {
    read: false,
    write: false,
    delete: false,
    approve: false,
    manageTemplates: false,
  },
  rota: { ...EMPTY_ROTA_PERMISSIONS },
};
