import { describe, expect, it } from "vitest";
import { EMPTY_ROLE_PERMISSIONS } from "@repo/schema";
import {
  buildDefaultRoleFormValues,
  buildRoleSubmitPayload,
  computeRotaPermissions,
} from "./role-permissions.util";

describe("role-permissions.util exact 8-key rota fidelity", () => {
  it("preserves exact subset of rota.* permissions without privilege escalation on round-trip", () => {
    const initial = {
      name: "Leave Approver",
      permissions: {
        ...EMPTY_ROLE_PERMISSIONS,
        rota: {
          read: true,
          write: false,
          publish: false,
          delete: false,
          overrideCompliance: false,
          manageRequests: true,
          manageAgency: false,
          managePolicy: false,
        },
      },
    };

    const formValues = buildDefaultRoleFormValues(initial);
    expect(formValues.moduleLevels.rota).toBe("Custom Access");
    expect(formValues.granularPermissions.rota).toEqual([
      "read",
      "manageRequests",
    ]);

    const submitted = buildRoleSubmitPayload(initial.name, formValues);
    expect(submitted.permissions.rota).toEqual(initial.permissions.rota);
  });

  it("does not misclassify partial { read: true } as Full Access", () => {
    const formValues = buildDefaultRoleFormValues({
      name: "Viewer",
      permissions: {
        ...EMPTY_ROLE_PERMISSIONS,
        rota: { read: true } as unknown as typeof EMPTY_ROLE_PERMISSIONS.rota,
      },
    });
    expect(formValues.moduleLevels.rota).toBe("Custom Access");
    expect(formValues.granularPermissions.rota).toEqual(["read"]);
  });

  it("returns all 8 true for Full Access and all 8 false for No Access or missing read", () => {
    expect(computeRotaPermissions("Full Access", [])).toEqual({
      read: true,
      write: true,
      publish: true,
      delete: true,
      overrideCompliance: true,
      manageRequests: true,
      manageAgency: true,
      managePolicy: true,
    });
    expect(computeRotaPermissions("No Access", ["read", "write"])).toEqual({
      read: false,
      write: false,
      publish: false,
      delete: false,
      overrideCompliance: false,
      manageRequests: false,
      manageAgency: false,
      managePolicy: false,
    });
    expect(computeRotaPermissions("Custom Access", ["write"])).toEqual({
      read: false,
      write: false,
      publish: false,
      delete: false,
      overrideCompliance: false,
      manageRequests: false,
      manageAgency: false,
      managePolicy: false,
    });
  });
});
