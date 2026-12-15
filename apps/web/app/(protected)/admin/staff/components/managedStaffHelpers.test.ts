import { describe, expect, it, vi } from "vitest";
import type { ManagedAccountStatusDTO } from "@repo/schema";
import type { StaffMember } from "../../../../../lib/types/staff";
import {
  buildStaffMenuActions,
  resolveStaffQuickAction,
  resolveStaffStatusDisplay,
} from "./managedStaffHelpers";

function makeMember(overrides: Partial<StaffMember> = {}): StaffMember {
  return {
    id: "user-1",
    fullName: "Jane Doe",
    email: "jane@example.com",
    role: { id: "role-1", name: "Carer" },
    isActive: true,
    authMode: "Cognito",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeManaged(
  overrides: Partial<ManagedAccountStatusDTO> = {},
): ManagedAccountStatusDTO {
  return {
    userId: "user-1",
    email: "jane@example.com",
    fullName: "Jane Doe",
    active: true,
    phase: "VerifyEmail",
    verificationDelivery: "Sent",
    invitationDelivery: "NotSent",
    lastError: null,
    ...overrides,
  };
}

describe("managedStaffHelpers", () => {
  it("resolves VerifyEmail, ProvisionIdentity, Invited, Activated, and Disabled display states", () => {
    const member = makeMember({ isActive: false });
    expect(resolveStaffStatusDisplay(member, makeManaged())).toEqual({
      label: "Verify Email",
      state: "warning",
      sublabel: "Verification sent",
      errorText: null,
    });
    expect(
      resolveStaffStatusDisplay(
        member,
        makeManaged({
          phase: "ProvisionIdentity",
          lastError: "ACCESS_ENROLLMENT_FAILED",
        }),
      ),
    ).toEqual({
      label: "Provisioning",
      state: "warning",
      sublabel: "Setup pending",
      errorText: "Access sync failed",
    });
    expect(
      resolveStaffStatusDisplay(
        member,
        makeManaged({ phase: "Invited", invitationDelivery: "Sent" }),
      ),
    ).toEqual({
      label: "Invited",
      state: "info",
      sublabel: "Invite sent",
      errorText: null,
    });
    expect(
      resolveStaffStatusDisplay(
        member,
        makeManaged({ phase: "Activated" }),
      ),
    ).toEqual({
      label: "Active",
      state: "success",
      sublabel: null,
      errorText: null,
    });
    expect(
      resolveStaffStatusDisplay(
        member,
        makeManaged({ active: false, phase: "Activated" }),
      ),
    ).toEqual({
      label: "Disabled",
      state: "inactive",
      sublabel: null,
      errorText: null,
    });
  });

  it("resolves quick inline button actions only when pending onboarding steps exist", () => {
    expect(resolveStaffQuickAction(makeManaged({ phase: "VerifyEmail" }))).toEqual({
      label: "Resend Email",
      action: "resend",
    });
    expect(resolveStaffQuickAction(makeManaged({ phase: "Invite" }))).toEqual({
      label: "Resend Invite",
      action: "resend",
    });
    expect(resolveStaffQuickAction(makeManaged({ phase: "Invited" }))).toEqual({
      label: "Resend Invite",
      action: "resend",
    });
    expect(
      resolveStaffQuickAction(makeManaged({ phase: "ProvisionIdentity" })),
    ).toEqual({
      label: "Retry",
      action: "retry",
    });
    expect(
      resolveStaffQuickAction(makeManaged({ phase: "Activated" })),
    ).toBeNull();
    expect(
      resolveStaffQuickAction(
        makeManaged({ active: false, phase: "VerifyEmail" }),
      ),
    ).toBeNull();
  });

  it("builds Cognito, non-manageable Cognito self, and Legacy menu actions safely", () => {
    const onViewProfile = vi.fn();
    const onManagedAction = vi.fn();
    const onToggleStatus = vi.fn();

    const verifyMenu = buildStaffMenuActions({
      member: makeMember(),
      managed: makeManaged({ phase: "VerifyEmail" }),
      onViewProfile,
      onManagedAction,
      onToggleStatus,
    });
    expect(verifyMenu.allowDelete).toBe(false);
    expect(verifyMenu.extra.map((i) => i.label)).toEqual([
      "View Profile",
      "Resend Verification Email",
      "Disable Account",
    ]);

    const activeMenu = buildStaffMenuActions({
      member: makeMember(),
      managed: makeManaged({ phase: "Activated" }),
      onViewProfile,
      onManagedAction,
      onToggleStatus,
    });
    expect(activeMenu.allowDelete).toBe(false);
    expect(activeMenu.extra.map((i) => i.label)).toEqual([
      "View Profile",
      "Send Password Reset",
      "Disable Account",
    ]);

    const selfAdminCognitoMenu = buildStaffMenuActions({
      member: makeMember({ authMode: "Cognito" }),
      managed: undefined,
      onViewProfile,
      onManagedAction,
      onToggleStatus,
    });
    expect(selfAdminCognitoMenu.allowDelete).toBe(false);
    expect(selfAdminCognitoMenu.extra.map((i) => i.label)).toEqual([
      "View Profile",
    ]);

    const legacyMenu = buildStaffMenuActions({
      member: makeMember({ authMode: "Legacy", isActive: true }),
      managed: undefined,
      onViewProfile,
      onManagedAction,
      onToggleStatus,
    });
    expect(legacyMenu.allowDelete).toBe(true);
    expect(legacyMenu.extra.map((i) => i.label)).toEqual([
      "View Profile",
      "Deactivate Account",
    ]);
  });
});
