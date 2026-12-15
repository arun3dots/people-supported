"use client";

import React, { useEffect, useState } from "react";
import { Check, RefreshCw, ShieldCheck } from "lucide-react";
import { Card, Text, Badge } from "@repo/ui/components/ui";

interface ProfileSecurityTabProps {
  mfaEnabled?: boolean;
  emailVerified?: boolean;
  passwordChangedAt?: string | null;
}

interface SecurityItem {
  label: string;
  passed: boolean;
}

export function ProfileSecurityTab({
  mfaEnabled = false,
  emailVerified = false,
  passwordChangedAt,
}: ProfileSecurityTabProps) {
  const [animatedProgress, setAnimatedProgress] = useState(0);

  const isPasswordFresh = passwordChangedAt
    ? (Date.now() - new Date(passwordChangedAt).getTime()) /
        (1000 * 60 * 60 * 24) <=
      90
    : true;

  const securityItems: SecurityItem[] = [
    { label: "MFA Enabled", passed: mfaEnabled },
    { label: "Email Verified", passed: emailVerified },
    { label: "Password updated within 90 days", passed: isPasswordFresh },
  ];

  const score = Math.round(
    (securityItems.filter((i) => i.passed).length / securityItems.length) *
      100,
  );
  const scoreLabel =
    score === 100 ? "Very Strong" : score >= 50 ? "Fair" : "Weak";

  useEffect(() => {
    const timer = setTimeout(() => {
      setAnimatedProgress(score);
    }, 150);
    return () => clearTimeout(timer);
  }, [score]);

  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (animatedProgress / 100) * circumference;

  return (
    <Card className="p-5 sm:p-6 flex flex-col items-center gap-4 border border-slate-200/80 shadow-none w-full font-sans">
      <Text size="base" weight="bold" className="w-full text-center text-slate-900">
        Account Security
      </Text>

      <div className="relative size-28 flex items-center justify-center my-1">
        <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="10"
          />
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke="#065f46"
            strokeWidth="10"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-1000 ease-out"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <Text size="lg" weight="bold" className="text-slate-900">
            {score}%
          </Text>
          <Text size="md" weight="semibold" className="text-emerald-800">
            {scoreLabel}
          </Text>
        </div>
      </div>

      <div className="w-full flex flex-col gap-2.5 my-1 divide-y divide-slate-100">
        {securityItems.map((item, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between w-full pt-2 first:pt-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              {item.passed ? (
                <div className="size-4 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
                  <Check className="size-2.5 text-emerald-800 stroke-[3]" />
                </div>
              ) : (
                <div className="size-4 flex items-center justify-center shrink-0">
                  <RefreshCw className="size-3 text-amber-500 stroke-[2.5]" />
                </div>
              )}
              <Text size="md" weight="medium" className="text-slate-700 truncate">
                {item.label}
              </Text>
            </div>

            <Badge
              variant="secondary"
              state={item.passed ? "success" : "inactive"}
              className="px-2.5 py-0.5 shadow-none"
            >
              {item.passed ? "Strong" : "Weak"}
            </Badge>
          </div>
        ))}
      </div>

      <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 flex items-center gap-2 text-xs text-slate-600">
        <ShieldCheck className="size-4 text-emerald-800 shrink-0" />
        <span>Password and MFA are managed via Cantra Cognito sign-in.</span>
      </div>
    </Card>
  );
}
