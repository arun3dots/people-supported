"use client";

import { Input, Label, Text } from "@repo/ui/components/ui";
import { Mail, Phone, ShieldCheck } from "lucide-react";
import type { UseFormRegister, FieldErrors } from "react-hook-form";
import type { SuperAdminCreateTenantDTO } from "@repo/schema";

type TenantCreateFormValues = Omit<SuperAdminCreateTenantDTO, "customPackage">;

interface StepProps {
  register: UseFormRegister<TenantCreateFormValues>;
  errors: FieldErrors<TenantCreateFormValues>;
  hidePassword?: boolean;
}

export function StepContact({
  register,
  errors,
  hidePassword = false,
}: StepProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div className="space-y-1.5 md:col-span-2 [&_[data-slot=input-error]]:hidden">
        <Label required htmlFor="primaryContactName">Administrator Full Name</Label>
        <Input
          id="primaryContactName"
          autoComplete="name"
          placeholder="Manager Name"
          {...register("primaryContactName")}
        />
        {errors.primaryContactName && (
          <Text size="xs" className="text-red-500 font-medium mt-1">
            {errors.primaryContactName.message}
          </Text>
        )}
      </div>
      <div className="space-y-1.5 [&_[data-slot=input-error]]:hidden">
        <Label required htmlFor="primaryContactEmail">Email Address</Label>
        <div className="relative">
          <Input
            id="primaryContactEmail"
            type="email"
            autoComplete="email"
            placeholder="admin@home.co.uk"
            {...register("primaryContactEmail")}
            className="pl-10"
          />
          <Mail className="absolute left-3.5 top-3 size-4 text-slate-400" />
        </div>
        {errors.primaryContactEmail && (
          <Text size="xs" className="text-red-500 font-medium mt-1">
            {errors.primaryContactEmail.message}
          </Text>
        )}
      </div>
      <div className="space-y-1.5 [&_[data-slot=input-error]]:hidden">
        <Label required htmlFor="primaryContactPhone">Phone Number</Label>
        <div className="relative">
          <Input
            id="primaryContactPhone"
            type="tel"
            autoComplete="tel"
            placeholder="+44 20 1234 5678"
            {...register("primaryContactPhone")}
            className="pl-10"
          />
          <Phone className="absolute left-3.5 top-3 size-4 text-slate-400" />
        </div>
        {errors.primaryContactPhone && (
          <Text size="xs" className="text-red-500 font-medium mt-1">
            {errors.primaryContactPhone.message}
          </Text>
        )}
      </div>
      {hidePassword ? (
        <div className="md:col-span-2 rounded-xl border border-emerald-200/70 bg-emerald-50/70 p-4 flex items-start gap-3">
          <div className="size-8 shrink-0 rounded-lg bg-white flex items-center justify-center text-emerald-800 shadow-2xs">
            <ShieldCheck className="size-4" />
          </div>
          <Text size="xs" className="text-emerald-900 leading-relaxed">
            No password is set here. After subscription payment is completed, the administrator will automatically receive their Cognito login invitation with a temporary password.
          </Text>
        </div>
      ) : (
        <div className="space-y-1.5 md:col-span-2 [&_[data-slot=input-error]]:hidden">
          <Label required htmlFor="password">Administrator Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••"
            {...register("password")}
          />
          {errors.password && (
            <Text size="xs" className="text-red-500 font-medium mt-1">
              {errors.password.message}
            </Text>
          )}
        </div>
      )}
    </div>
  );
}
