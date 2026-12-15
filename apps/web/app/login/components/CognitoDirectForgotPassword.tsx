"use client";

import React, { useState } from "react";
import { ArrowLeft, KeyRound, Mail } from "lucide-react";
import {
  COGNITO_DIRECT_CONFIRM_FORGOT_PASSWORD,
  COGNITO_DIRECT_FORGOT_PASSWORD,
} from "@repo/endpoints";
import {
  cognitoDirectConfirmForgotPasswordSchema,
  cognitoDirectForgotPasswordSchema,
} from "@repo/schema";
import { Button, Input } from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import { makeAPICall } from "../../../lib/api";

interface CognitoDirectForgotPasswordProps {
  initialEmail?: string;
  onBack: () => void;
  onCompleted: (email: string) => void;
}

export function CognitoDirectForgotPassword({
  initialEmail = "",
  onBack,
  onCompleted,
}: CognitoDirectForgotPasswordProps) {
  const [step, setStep] = useState<"request" | "confirm">("request");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { toast } = useToast();

  async function handleRequestCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = cognitoDirectForgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }
    setSubmitting(true);
    try {
      await makeAPICall(COGNITO_DIRECT_FORGOT_PASSWORD, parsed.data);
      setStep("confirm");
      toast({
        title: "Verification code sent",
        description: "Check your email inbox for a 6-digit password reset code.",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset code.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    const parsed = cognitoDirectConfirmForgotPasswordSchema.safeParse({
      email,
      code,
      newPassword,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your reset details.");
      return;
    }
    setSubmitting(true);
    try {
      await makeAPICall(COGNITO_DIRECT_CONFIRM_FORGOT_PASSWORD, parsed.data);
      toast({
        title: "Password updated",
        description: "You can now sign in with your new password.",
      });
      onCompleted(parsed.data.email);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not reset your password.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:underline"
      >
        <ArrowLeft className="size-4" />
        Back to sign in
      </button>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
        >
          {error}
        </p>
      )}

      {step === "request" ? (
        <form noValidate onSubmit={handleRequestCode} className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900">Reset password</h2>
            <p className="text-sm text-slate-600">
              Enter your email address and we will send a verification code.
            </p>
          </div>
          <label className="block space-y-1">
            <span className="text-md font-bold text-slate-800">Email Address</span>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-3.5 size-4 text-slate-400" />
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@organization.com"
                className="pl-10"
              />
            </div>
          </label>
          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? "Sending code…" : "Send verification code"}
          </Button>
        </form>
      ) : (
        <form noValidate onSubmit={handleConfirmReset} className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-slate-900">
              Enter verification code
            </h2>
            <p className="text-sm text-slate-600">
              Enter the code sent to {email} and choose your new password.
            </p>
          </div>
          <label className="block space-y-1">
            <span className="text-md font-bold text-slate-800">Verification Code</span>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3.5 top-3.5 size-4 text-slate-400" />
              <Input
                type="text"
                inputMode="numeric"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Enter code"
                className="pl-10"
              />
            </div>
          </label>
          <label className="block space-y-1">
            <span className="text-md font-bold text-slate-800">New Password</span>
            <Input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 12 characters"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-md font-bold text-slate-800">
              Confirm New Password
            </span>
            <Input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
            />
          </label>
          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? "Updating password…" : "Update password"}
          </Button>
        </form>
      )}
    </div>
  );
}
