"use client";

import { AccountSecuritySection } from "../components/AccountSecuritySection";
import { AuthenticationSecuritySection } from "../components/AuthenticationSecuritySection";
import { RecentActivitiesSection } from "../components/RecentActivitiesSection";

export function SecuritySettings() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <div>
        <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#141F1E]">
          Security
        </h1>
        <p className="text-[#5D5D5D] mt-1 text-md">
          Manage security settings and account protection
        </p>
      </div>

      <AccountSecuritySection />
      <AuthenticationSecuritySection />
      <RecentActivitiesSection />
    </div>
  );
}
