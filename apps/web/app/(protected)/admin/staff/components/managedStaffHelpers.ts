import { Ban, CheckCircle2, Eye, KeyRound, Mail, RefreshCw } from "lucide-react";
import type {
  ManagedAccountActionDTO,
  ManagedAccountStatusDTO,
} from "@repo/schema";
import type { BadgeState } from "../../../../../lib/components/shared/tableColumns";
import type { RowActionItem } from "../../../../../lib/components/shared/RowActions";
import type { StaffMember } from "../../../../../lib/types/staff";

export interface StaffStatusDisplay {
  label: string;
  state: BadgeState;
  sublabel: string | null;
  errorText: string | null;
}

export interface StaffQuickAction {
  label: string;
  action: ManagedAccountActionDTO["action"];
}

function formatManagedError(code: string | null): string | null {
  if (!code) return null;
  if (code === "IDENTITY_CONFLICT") return "Identity conflict";
  if (code === "ACCESS_ENROLLMENT_FAILED") return "Access sync failed";
  if (code === "VERIFICATION_DELIVERY_FAILED")
    return "Verification email failed";
  if (code === "INVITATION_DELIVERY_FAILED") return "Invite delivery failed";
  return "Operation failed";
}

export function resolveStaffStatusDisplay(
  member: StaffMember,
  managed?: ManagedAccountStatusDTO,
): StaffStatusDisplay {
  if (!managed) {
    return {
      label: member.isActive ? "Active" : "Inactive",
      state: member.isActive ? "success" : "inactive",
      sublabel: null,
      errorText: null,
    };
  }
  if (!managed.active) {
    return {
      label: "Disabled",
      state: "inactive",
      sublabel: null,
      errorText: null,
    };
  }
  const errorText = formatManagedError(managed.lastError);
  switch (managed.phase) {
    case "VerifyEmail":
      return {
        label: "Verify Email",
        state: "warning",
        sublabel:
          managed.verificationDelivery === "Failed"
            ? "Email failed"
            : "Verification sent",
        errorText,
      };
    case "ProvisionIdentity":
      return {
        label: "Provisioning",
        state: "warning",
        sublabel: "Setup pending",
        errorText,
      };
    case "Invite":
    case "Invited":
      return {
        label: "Invited",
        state: "info",
        sublabel:
          managed.invitationDelivery === "Failed"
            ? "Invite failed"
            : "Invite sent",
        errorText,
      };
    case "Activated":
    default:
      return {
        label: "Active",
        state: "success",
        sublabel: null,
        errorText,
      };
  }
}

export function resolveStaffQuickAction(
  managed?: ManagedAccountStatusDTO,
): StaffQuickAction | null {
  if (!managed || !managed.active) return null;
  if (managed.phase === "VerifyEmail") {
    return { label: "Resend Email", action: "resend" };
  }
  if (managed.phase === "Invite" || managed.phase === "Invited") {
    return { label: "Resend Invite", action: "resend" };
  }
  if (managed.phase === "ProvisionIdentity") {
    return { label: "Retry", action: "retry" };
  }
  return null;
}

export function buildStaffMenuActions({
  member,
  managed,
  onViewProfile,
  onManagedAction,
  onToggleStatus,
}: {
  member: StaffMember;
  managed?: ManagedAccountStatusDTO;
  onViewProfile: (id: string) => void;
  onManagedAction?: (
    userId: string,
    action: ManagedAccountActionDTO["action"],
  ) => void;
  onToggleStatus: (id: string, currentStatus: boolean) => void;
}): { extra: RowActionItem[]; allowDelete: boolean } {
  const extra: RowActionItem[] = [
    {
      label: "View Profile",
      icon: Eye,
      onClick: () => onViewProfile(member.id),
    },
  ];

  if (managed && onManagedAction) {
    if (managed.active && managed.phase === "VerifyEmail") {
      extra.push({
        label: "Resend Verification Email",
        icon: Mail,
        onClick: () => onManagedAction(member.id, "resend"),
      });
    }
    if (
      managed.active &&
      (managed.phase === "Invite" || managed.phase === "Invited")
    ) {
      extra.push({
        label: "Resend Invitation Email",
        icon: Mail,
        onClick: () => onManagedAction(member.id, "resend"),
      });
    }
    if (managed.active && managed.phase === "ProvisionIdentity") {
      extra.push({
        label: "Retry Provisioning",
        icon: RefreshCw,
        onClick: () => onManagedAction(member.id, "retry"),
      });
    }
    if (managed.active && managed.phase === "Activated") {
      extra.push({
        label: "Send Password Reset",
        icon: KeyRound,
        onClick: () => onManagedAction(member.id, "reset-password"),
      });
    }
    extra.push({
      label: managed.active ? "Disable Account" : "Enable Account",
      icon: managed.active ? Ban : CheckCircle2,
      destructive: managed.active,
      onClick: () =>
        onManagedAction(member.id, managed.active ? "disable" : "enable"),
    });
    return { extra, allowDelete: false };
  }

  if (member.authMode === "Cognito") {
    return { extra, allowDelete: false };
  }

  extra.push({
    label: member.isActive ? "Deactivate Account" : "Activate Account",
    onClick: () => onToggleStatus(member.id, member.isActive),
  });
  return { extra, allowDelete: true };
}

export function formatManagedActionToast(
  action: ManagedAccountActionDTO["action"],
): { title: string; description: string } {
  switch (action) {
    case "resend":
      return {
        title: "Email Resent",
        description: "The verification or invitation email has been resent.",
      };
    case "retry":
      return {
        title: "Provisioning Retried",
        description: "Identity provisioning has been retried for this account.",
      };
    case "reset-password":
      return {
        title: "Password Reset Sent",
        description: "A Cognito password reset code has been emailed.",
      };
    case "disable":
      return {
        title: "Account Disabled",
        description: "Staff access has been disabled for this organization.",
      };
    case "enable":
      return {
        title: "Account Enabled",
        description: "Staff access has been restored for this organization.",
      };
  }
}
