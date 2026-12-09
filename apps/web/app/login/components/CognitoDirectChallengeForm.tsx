"use client";

import React, { useState } from "react";
import { Check, Copy, KeyRound, ShieldCheck } from "lucide-react";
import type { AccessDirectChallengeName } from "@repo/schema";
import { Button, Input } from "@repo/ui/components/ui";

export interface DirectChallengeState {
  challenge: AccessDirectChallengeName;
  challengeToken: string;
  totpSecret?: string;
  qrCodeDataUrl?: string;
}

interface CognitoDirectChallengeFormProps {
  challengeState: DirectChallengeState;
  error: string | null;
  submitting: boolean;
  newPassword: string;
  confirmPassword: string;
  otpCode: string;
  onNewPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onOtpCodeChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onReset: () => void;
}

export function CognitoDirectChallengeForm({
  challengeState,
  error,
  submitting,
  newPassword,
  confirmPassword,
  otpCode,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onOtpCodeChange,
  onSubmit,
  onReset,
}: CognitoDirectChallengeFormProps) {
  const [copiedSecret, setCopiedSecret] = useState(false);
  const isNewPassword = challengeState.challenge === "NEW_PASSWORD_REQUIRED";
  const isMfaSetup = challengeState.challenge === "MFA_SETUP";

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4">
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
        >
          {error}
        </p>
      )}

      <div className="space-y-1">
        <div className="flex items-center gap-2 text-emerald-800">
          <ShieldCheck className="size-5" />
          <h2 className="text-lg font-bold text-slate-900">
            {isNewPassword
              ? "Create your new password"
              : isMfaSetup
                ? "Set up authenticator app"
                : "Two-factor verification"}
          </h2>
        </div>
        <p className="text-sm text-slate-600">
          {isNewPassword
            ? "Replace your temporary password before setting up two-factor authentication."
            : isMfaSetup
              ? "Scan the QR code below with Google Authenticator or Microsoft Authenticator, then enter the 6-digit code."
              : "Enter the 6-digit code from your authenticator app."}
        </p>
      </div>

      {isMfaSetup && challengeState.qrCodeDataUrl && (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <img
            src={challengeState.qrCodeDataUrl}
            alt="Authenticator QR code"
            className="size-44 rounded-lg bg-white p-2"
          />
          {challengeState.totpSecret && (
            <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <code className="truncate text-xs font-mono text-slate-700">
                {challengeState.totpSecret}
              </code>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(
                    challengeState.totpSecret ?? "",
                  );
                  setCopiedSecret(true);
                  setTimeout(() => setCopiedSecret(false), 2000);
                }}
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-800"
              >
                {copiedSecret ? (
                  <Check className="size-3.5" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                {copiedSecret ? "Copied" : "Copy"}
              </button>
            </div>
          )}
        </div>
      )}

      {isNewPassword ? (
        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="text-md font-bold text-slate-800">
              New Password
            </span>
            <Input
              type="password"
              required
              value={newPassword}
              onChange={(e) => onNewPasswordChange(e.target.value)}
              placeholder="Enter new password"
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
              onChange={(e) => onConfirmPasswordChange(e.target.value)}
              placeholder="Confirm new password"
            />
          </label>
        </div>
      ) : (
        <label className="block space-y-1">
          <span className="text-md font-bold text-slate-800">
            6-digit Authenticator Code
          </span>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3.5 top-3.5 size-4 text-slate-400" />
            <Input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={otpCode}
              onChange={(e) => onOtpCodeChange(e.target.value.replace(/\D/g, ""))}
              placeholder="123456"
              className="pl-10 tracking-widest"
            />
          </div>
        </label>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={submitting}>
        {submitting
          ? "Verifying…"
          : isNewPassword
            ? "Save password & continue"
            : "Verify & sign in"}
      </Button>

      <button
        type="button"
        onClick={onReset}
        className="block w-full text-center text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        Use a different account
      </button>
    </form>
  );
}
