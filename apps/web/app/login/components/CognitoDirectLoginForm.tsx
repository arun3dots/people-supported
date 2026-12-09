"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { COGNITO_DIRECT_LOGIN, COGNITO_DIRECT_RESPOND } from "@repo/endpoints";
import {
  cognitoDirectLoginSchema,
  cognitoDirectRespondSchema,
  type CognitoDirectClientResultDTO,
} from "@repo/schema";
import { Button, Input } from "@repo/ui/components/ui";
import { useToast } from "@repo/ui/hooks";
import { makeAPICall } from "../../../lib/api";
import { resolveSafeNextPath } from "../../../lib/auth/apiBase";
import { useAuth } from "../../../lib/context/AuthContext";
import {
  CognitoDirectChallengeForm,
  type DirectChallengeState,
} from "./CognitoDirectChallengeForm";
import { CognitoDirectForgotPassword } from "./CognitoDirectForgotPassword";

export function CognitoDirectLoginForm({
  nextPath,
}: {
  nextPath?: string | null;
}) {
  const [mode, setMode] = useState<"credentials" | "challenge" | "forgot">(
    "credentials",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [challengeState, setChallengeState] =
    useState<DirectChallengeState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { refreshUser } = useAuth();
  const { toast } = useToast();
  const destination = resolveSafeNextPath(nextPath) ?? "/dashboard";

  async function applyAuthResult(result: CognitoDirectClientResultDTO) {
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
      setMode("challenge");
      return;
    }

    await refreshUser();
    toast({ title: "Welcome back", description: "Signed in successfully." });
    window.location.replace(destination);
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = cognitoDirectLoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Enter your email and password.",
      );
      return;
    }
    setSubmitting(true);
    try {
      const result = await makeAPICall<CognitoDirectClientResultDTO>(
        COGNITO_DIRECT_LOGIN,
        parsed.data,
      );
      await applyAuthResult(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Invalid email or password.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleChallengeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!challengeState) return;
    setError(null);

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
      setError(
        parsed.error.issues[0]?.message ?? "Check your input and try again.",
      );
      return;
    }
    setSubmitting(true);
    try {
      const result = await makeAPICall<CognitoDirectClientResultDTO>(
        COGNITO_DIRECT_RESPOND,
        parsed.data,
      );
      await applyAuthResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setSubmitting(false);
    }
  }

  if (mode === "forgot") {
    return (
      <CognitoDirectForgotPassword
        initialEmail={email}
        onBack={() => {
          setError(null);
          setMode("credentials");
        }}
        onCompleted={(updatedEmail) => {
          setEmail(updatedEmail);
          setPassword("");
          setError(null);
          setMode("credentials");
        }}
      />
    );
  }

  if (mode === "challenge" && challengeState) {
    return (
      <CognitoDirectChallengeForm
        challengeState={challengeState}
        error={error}
        submitting={submitting}
        newPassword={newPassword}
        confirmPassword={confirmPassword}
        otpCode={otpCode}
        onNewPasswordChange={setNewPassword}
        onConfirmPasswordChange={setConfirmPassword}
        onOtpCodeChange={setOtpCode}
        onSubmit={handleChallengeSubmit}
        onReset={() => {
          setChallengeState(null);
          setError(null);
          setMode("credentials");
        }}
      />
    );
  }

  return (
    <form noValidate className="space-y-4" onSubmit={handleLogin}>
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
        >
          {error}
        </p>
      )}

      <div className="space-y-1">
        <label
          className="block text-md font-bold text-slate-800"
          htmlFor="cognito-email"
        >
          Email Address
        </label>
        <Input
          id="cognito-email"
          type="email"
          autoComplete="username"
          placeholder="Enter your email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div className="space-y-1">
        <label
          className="block text-md font-bold text-slate-800"
          htmlFor="cognito-password"
        >
          Password
        </label>
        <div className="relative">
          <Input
            id="cognito-password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="pr-10"
          />
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
            onClick={() => setShowPassword((prev) => !prev)}
          >
            {showPassword ? (
              <EyeOff className="size-4" />
            ) : (
              <Eye className="size-4" />
            )}
          </button>
        </div>
        <div className="pt-0.5 text-right">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setMode("forgot");
            }}
            className="text-sm font-semibold text-emerald-800 hover:underline"
          >
            Forgot Password?
          </button>
        </div>
      </div>

      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={submitting}
      >
        {submitting ? "Signing In…" : "Sign In"}
      </Button>

      <div className="pt-2 text-center text-sm font-medium text-slate-600">
        Don&apos;t have an account?{" "}
        <Link
          href="/signup"
          className="font-bold text-emerald-800 hover:underline"
        >
          Sign up
        </Link>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-slate-100 pt-2 text-sm text-slate-500">
        <Link
          href="/privacy-policy"
          className="hover:text-slate-800 hover:underline"
        >
          Privacy Notice
        </Link>
        <span>•</span>
        <Link href="/terms" className="hover:text-slate-800 hover:underline">
          Terms of Service
        </Link>
        <span>•</span>
        <Link href="/dpa" className="hover:text-slate-800 hover:underline">
          Data Processing Agreement (DPA)
        </Link>
      </div>
    </form>
  );
}
