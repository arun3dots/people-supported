"use client";

import { useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import {
  cognitoDirectLoginSchema,
  cognitoDirectRespondSchema,
  type AccessDirectChallengeName,
  type CognitoDirectClientResultDTO,
} from "@repo/schema";
import { Button, Input, Label } from "@repo/ui/components/ui";
import { resolveApiUrl, resolveSafeNextPath } from "../../../lib/auth/apiBase";
import { useAuth } from "../../../lib/context/AuthContext";

interface ChallengeState {
  challenge: AccessDirectChallengeName;
  challengeToken: string;
  totpSecret?: string;
  qrCodeDataUrl?: string;
}

async function postDirect<T>(path: string, body: object): Promise<T> {
  const url = resolveApiUrl(`/auth/cognito/direct/${path}`);
  const res = await fetch(url.toString(), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { message?: string };
  if (!res.ok) {
    throw new Error(data.message || "Authentication failed.");
  }
  return data as T;
}

export function CognitoDirectLoginForm({
  nextPath,
}: {
  nextPath?: string | null;
}) {
  const { refreshUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [challengeState, setChallengeState] = useState<ChallengeState | null>(
    null,
  );
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const destination = resolveSafeNextPath(nextPath) ?? "/dashboard";

  async function applyResult(result: CognitoDirectClientResultDTO) {
    if (result.status === "CHALLENGE") {
      setChallengeState({
        challenge: result.challenge,
        challengeToken: result.challengeToken,
        totpSecret: result.totpSecret,
        qrCodeDataUrl: result.qrCodeDataUrl,
      });
      setOtpCode("");
      setNewPassword("");
      setConfirmPassword("");
      return;
    }
    await refreshUser();
    window.location.replace(destination);
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = cognitoDirectLoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter your email and password.");
      return;
    }
    setSubmitting(true);
    try {
      await applyResult(await postDirect("login", parsed.data));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid email or password.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRespond(e: React.FormEvent) {
    e.preventDefault();
    if (!challengeState) return;
    setError("");
    if (
      challengeState.challenge === "NEW_PASSWORD_REQUIRED" &&
      newPassword !== confirmPassword
    ) {
      setError("Passwords do not match.");
      return;
    }
    const payload =
      challengeState.challenge === "NEW_PASSWORD_REQUIRED"
        ? { challengeToken: challengeState.challengeToken, newPassword }
        : { challengeToken: challengeState.challengeToken, code: otpCode };
    const parsed = cognitoDirectRespondSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your input and try again.");
      return;
    }
    setSubmitting(true);
    try {
      await applyResult(await postDirect("respond", parsed.data));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setSubmitting(false);
    }
  }

  if (challengeState) {
    const isNewPassword = challengeState.challenge === "NEW_PASSWORD_REQUIRED";
    const isMfaSetup = challengeState.challenge === "MFA_SETUP";
    return (
      <form className="space-y-4" onSubmit={handleRespond}>
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}
        <div className="flex items-center gap-2 text-emerald-800">
          <ShieldCheck className="size-4" />
          <span className="text-sm font-bold text-slate-900">
            {isNewPassword
              ? "Set new password"
              : isMfaSetup
                ? "Set up authenticator app"
                : "SuperAdmin MFA verification"}
          </span>
        </div>
        {isMfaSetup && challengeState.qrCodeDataUrl && (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <img
              src={challengeState.qrCodeDataUrl}
              alt="Authenticator QR code"
              className="size-40 rounded bg-white p-1.5"
            />
            {challengeState.totpSecret && (
              <div className="flex w-full items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2 py-1.5">
                <code className="truncate text-xs font-mono text-slate-700">
                  {challengeState.totpSecret}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(challengeState.totpSecret ?? "");
                    setCopiedSecret(true);
                    setTimeout(() => setCopiedSecret(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800"
                >
                  {copiedSecret ? <Check className="size-3" /> : <Copy className="size-3" />}
                  {copiedSecret ? "Copied" : "Copy"}
                </button>
              </div>
            )}
          </div>
        )}
        {isNewPassword ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label required htmlFor="sa-new-pw">New Password</Label>
              <Input
                id="sa-new-pw"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label required htmlFor="sa-confirm-pw">Confirm Password</Label>
              <Input
                id="sa-confirm-pw"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            <Label required htmlFor="sa-otp">6-digit Code</Label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-3 size-4 text-slate-400" />
              <Input
                id="sa-otp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="pl-9 tracking-widest"
              />
            </div>
          </div>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting ? "Verifying…" : isNewPassword ? "Save & continue" : "Verify & sign in"}
        </Button>
      </form>
    );
  }

  return (
    <form className="space-y-4" onSubmit={handleLogin}>
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}
      <div className="space-y-1">
        <Label required htmlFor="sa-cognito-email">Administrator Email</Label>
        <Input
          id="sa-cognito-email"
          type="email"
          placeholder="admin@platform.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label required htmlFor="sa-cognito-password">Security Password</Label>
        <div className="relative">
          <Input
            id="sa-cognito-password"
            type={showPassword ? "text" : "password"}
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="pr-10"
          />
          <button
            type="button"
            className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
            onClick={() => setShowPassword((prev) => !prev)}
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>
      <Button type="submit" size="lg" className="w-full" disabled={submitting}>
        {submitting ? "Signing In…" : "Sign In"}
      </Button>
    </form>
  );
}
