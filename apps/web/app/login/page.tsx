import React from "react";
import Image from "next/image";
import { COGNITO_START_PATH } from "@repo/endpoints";
import { Button } from "@repo/ui/components/ui";
import { CognitoDirectLoginForm } from "./components/CognitoDirectLoginForm";
import { CognitoLoginContinuation } from "./components/CognitoLoginContinuation";

export const dynamic = "force-dynamic";

const FAILURE_MESSAGES: Record<string, string> = {
  mfa_failed:
    "Multi-factor authentication was not completed. Please try signing in again.",
  account_disabled:
    "Your account or organisation is disabled or unavailable. Please contact your administrator.",
  unauthorized: "Your account is not authorised to access this portal.",
};

function firstParam(val?: string | string[]): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    cognito?: string | string[];
    reason?: string | string[];
    next?: string | string[];
  }>;
}) {
  const directEnabled = process.env.COGNITO_DIRECT_LOGIN_ENABLED === "true";
  const params = await searchParams;
  const cognito = firstParam(params.cognito);
  const reason = firstParam(params.reason);
  const nextPath = firstParam(params.next);
  const failureMessage =
    cognito === "failed"
      ? (reason && FAILURE_MESSAGES[reason]) ||
        "Managed sign-in failed. Please try again."
      : null;

  return (
    <div className="flex min-h-screen w-full bg-slate-50 font-sans overflow-hidden">
      <div className="flex w-full lg:w-1/2 items-center justify-center p-6 sm:p-12 lg:p-16">
        <div className="bg-white rounded-2xl p-8 sm:p-12 shadow-xl border border-slate-100/80 max-w-md w-full space-y-6">
          <div className="text-center space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Welcome Back
            </h1>
            <p className="text-md sm:text-md font-medium text-slate-500">
              Sign in to continue to your account
            </p>
          </div>

          <div className="space-y-3">
            {cognito === "complete" && (
              <CognitoLoginContinuation mode="complete" nextPath={nextPath} />
            )}
            {failureMessage && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
              >
                {failureMessage}
              </p>
            )}
            {directEnabled ? (
              <CognitoDirectLoginForm nextPath={nextPath} />
            ) : (
              <>
                <Button asChild variant="outline" size="lg" className="w-full">
                  <a href={`/api${COGNITO_START_PATH}`}>Sign in with Cognito</a>
                </Button>
                {failureMessage &&
                  process.env.NEXT_PUBLIC_AUTH_ACCESS_CONSOLE_ENABLED ===
                    "true" && (
                    <a
                      className="block text-center text-sm text-slate-700 underline"
                      href={`/api${COGNITO_START_PATH}?reauthenticate=1`}
                    >
                      Sign in again with MFA
                    </a>
                  )}
              </>
            )}
          </div>

          {reason === "session_expired" && cognito !== "complete" && (
            <CognitoLoginContinuation
              mode="session_expired"
              nextPath={nextPath}
            />
          )}
        </div>
      </div>

      <div className="hidden lg:block lg:w-1/2 relative bg-slate-100">
        <Image
          unoptimized
          src="/images/common/signup-right-image.png"
          alt="Sign In banner"
          fill
          className="object-cover"
          priority
        />
      </div>
    </div>
  );
}
