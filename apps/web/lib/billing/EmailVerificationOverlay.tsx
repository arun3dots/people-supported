"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { MailWarning, LogOut } from "lucide-react";
import { Button } from "@repo/ui/components/ui";
import { useAuth } from "../context/AuthContext";

const OVERLAY_EXEMPT_PREFIXES = [
  "/pay",
  "/billing",
  "/onboarding",
  "/login",
  "/verify",
  "/verify-invitation",
];

/**
 * Full-screen gate for users whose email isn't verified yet.
 */
export function EmailVerificationOverlay() {
  const { user, loading, logout, refreshUser } = useAuth();
  const pathname = usePathname();

  const isExemptRoute = OVERLAY_EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  const gated =
    !isExemptRoute &&
    !loading &&
    !!user?.tenantId &&
    user.emailVerified === false;

  useEffect(() => {
    if (!gated) return;
    const id = setInterval(() => void refreshUser(), 8000);
    return () => clearInterval(id);
  }, [gated, refreshUser]);

  if (!gated) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
          <MailWarning className="h-8 w-8" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-foreground">
          Verify your email
        </h2>
        <p className="mt-3 text-md text-muted-foreground">
          Your email{user?.email ? ` (${user.email})` : ""} isn&apos;t verified
          yet. Please open the verification link sent to your inbox, or contact
          your administrator.
        </p>

        <div className="mt-8 flex flex-col gap-3">
          <Button
            size="lg"
            variant="outline"
            className="w-full gap-2"
            onClick={() => void logout()}
          >
            <LogOut className="h-5 w-5" />
            Log out
          </Button>
        </div>

        <p className="mt-6 text-md text-muted-foreground">
          Already verified? This will update automatically.
        </p>
      </div>
    </div>
  );
}
