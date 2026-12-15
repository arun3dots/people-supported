"use client";

import React, { useEffect, useRef, useState } from "react";
import { createManagedAccountSchema } from "@repo/schema";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import { Loader2, MailPlus } from "lucide-react";
import { useCreateManagedStaffMutation } from "../../../../../lib/queries/staff";

interface InviteManagedStaffModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roles: { id: string; name: string }[];
  branches: { id: string; name: string }[];
  defaultBranchId?: string | null;
}

export function InviteManagedStaffModal({
  open,
  onOpenChange,
  roles,
  branches,
  defaultBranchId,
}: InviteManagedStaffModalProps): React.JSX.Element {
  const { toast } = useToast();
  const createMutation = useCreateManagedStaffMutation();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const requestRef = useRef<{ key: string; signature: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (!branchId && branches.length > 0) {
      const preferred =
        defaultBranchId && branches.some((b) => b.id === defaultBranchId)
          ? defaultBranchId
          : branches[0]!.id;
      setBranchId(preferred);
    }
  }, [open, branches, branchId, defaultBranchId]);

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setFormError(null);
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (createMutation.isPending) return;
    setFormError(null);

    const signature = JSON.stringify({
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      roleId,
      branchId,
    });
    if (requestRef.current?.signature !== signature) {
      requestRef.current = { key: crypto.randomUUID(), signature };
    }

    const parsed = createManagedAccountSchema.safeParse({
      requestId: requestRef.current.key,
      fullName,
      email,
      roleId,
      branchId,
    });
    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ??
          "Please fill in full name, valid email, role, and branch.",
      );
      return;
    }

    try {
      const created = await createMutation.mutateAsync(parsed.data);
      requestRef.current = null;
      toast({
        title: "Staff Invitation Started",
        description:
          created.phase === "VerifyEmail"
            ? `Verification email queued for ${created.email}. You can resend it anytime from the Staff Directory.`
            : `${created.fullName} has been invited to this organization.`,
        variant: "success",
      });
      setFullName("");
      setEmail("");
      setRoleId("");
      onOpenChange(false);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Could not invite staff member.";
      setFormError(message);
      toast({
        variant: "error",
        title: "Invitation Failed",
        description: message,
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg font-sans">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
              <MailPlus className="size-4" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold text-slate-900">
                Invite Staff Member
              </DialogTitle>
              <DialogDescription className="text-sm text-slate-500">
                Staff receive an email verification link first. Cognito access is
                provisioned once they confirm their address.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-2 py-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
            <div className="space-y-1.5">
              <Label htmlFor="invite-full-name" className="text-md font-bold text-slate-800">
                Full name *
              </Label>
              <Input
                id="invite-full-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Amelia Hart"
                maxLength={150}
                className="h-10 rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-email" className="text-md font-bold text-slate-800">
                Work email *
              </Label>
              <Input
                id="invite-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@cantracare.co.uk"
                maxLength={254}
                className="h-10 rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-role" className="text-md font-bold text-slate-800">
                Role *
              </Label>
              <Select value={roleId} onValueChange={setRoleId}>
                <SelectTrigger id="invite-role" className="h-10 rounded-xl border-slate-200">
                  <SelectValue placeholder="Select a role" />
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-branch" className="text-md font-bold text-slate-800">
                Branch *
              </Label>
              <Select value={branchId} onValueChange={setBranchId}>
                <SelectTrigger id="invite-branch" className="h-10 rounded-xl border-slate-200">
                  <SelectValue placeholder="Select a branch" />
                </SelectTrigger>
                <SelectContent>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
            >
              {formError}
            </p>
          )}

          <DialogFooter className="pt-3 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleClose(false)}
              className="rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="lg"
              disabled={
                createMutation.isPending ||
                roles.length === 0 ||
                branches.length === 0
              }
              className="bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl font-bold gap-2"
            >
              {createMutation.isPending && (
                <Loader2 className="size-4 animate-spin" />
              )}
              {createMutation.isPending ? "Inviting..." : "Invite user"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
