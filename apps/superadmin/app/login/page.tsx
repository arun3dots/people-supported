import Image from "next/image";
import { Button } from "@repo/ui/components/ui";
import { CognitoDirectLoginForm } from "./components/CognitoDirectLoginForm";
import { CognitoLoginContinuation } from "./components/CognitoLoginContinuation";
import { LoginHero } from "./components/LoginHero";

export const dynamic = "force-dynamic";

const COGNITO_SUPERADMIN_START_PATH = "/auth/cognito/start?app=superadmin";

const REASON_MESSAGES: Record<string, string> = {
  unauthorized:
    "Your account does not have SuperAdmin privileges for this portal.",
  mfa_failed:
    "Multi-factor authentication was not completed. Please try signing in again.",
  account_disabled:
    "Your SuperAdmin account is disabled or unavailable.",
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

  let alertMessage: string | null = null;
  if (cognito === "failed") {
    alertMessage =
      (reason && REASON_MESSAGES[reason]) ||
      "Managed sign-in failed. Please try again.";
  } else if (reason && REASON_MESSAGES[reason]) {
    alertMessage = REASON_MESSAGES[reason];
  }

  return (
    <div className="flex min-h-screen w-full bg-slate-50 font-sans overflow-hidden">
      {/* Left side - Login Form */}
      <div className="flex w-full lg:w-1/2 items-center justify-center p-6 sm:p-12 lg:p-16">
        <div className="bg-white rounded-2xl p-8 sm:p-12 shadow-xl border border-slate-100/80 max-w-md w-full space-y-6">
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="flex items-center justify-center gap-2.5">
              <Image
                unoptimized
                src="/primary-logo.png"
                alt="Cantra Care"
                width={160}
                height={44}
                className="h-10 w-auto object-contain"
                priority
              />
              <span className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200/70 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                SuperAdmin
              </span>
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                SuperAdmin Portal
              </h1>
              <p className="text-sm font-medium text-slate-500">
                Enter your administrative credentials to access the system control
                panel.
              </p>
            </div>
          </div>

          {alertMessage && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
            >
              {alertMessage}
            </p>
          )}

          <div className="space-y-3">
            {cognito === "complete" && (
              <CognitoLoginContinuation mode="complete" nextPath={nextPath} />
            )}
            {directEnabled ? (
              <CognitoDirectLoginForm nextPath={nextPath} />
            ) : (
              <Button asChild variant="outline" size="lg" className="w-full">
                <a href={`/api${COGNITO_SUPERADMIN_START_PATH}`}>
                  Sign in with Cognito
                </a>
              </Button>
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

      {/* Right side - Graphic */}
      <LoginHero />
    </div>
  );
}
