"use client";

import React from "react";
import {
  Controller,
  type Control,
  type FieldErrors,
  type UseFormRegister,
  type UseFormSetValue,
} from "react-hook-form";
import { format } from "date-fns";
import { STANDARD_OPERATIONAL_ROLES } from "@repo/rota-engine";
import type { UpdateStaffDTO } from "@repo/schema";
import {
  Checkbox,
  DatePicker,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/ui";

interface StaffEditRotaFieldsProps {
  control: Control<UpdateStaffDTO>;
  register: UseFormRegister<UpdateStaffDTO>;
  errors: FieldErrors<UpdateStaffDTO>;
  setValue: UseFormSetValue<UpdateStaffDTO>;
  nmcPinExpiryValue?: string | Date | null;
  nmcRevalidationDateValue?: string | Date | null;
  contractedHoursRaw: string;
  onContractedHoursRawChange: (val: string) => void;
}

export function StaffEditRotaFields({
  control,
  register,
  errors,
  setValue,
  nmcPinExpiryValue,
  nmcRevalidationDateValue,
  contractedHoursRaw,
  onContractedHoursRawChange,
}: StaffEditRotaFieldsProps): React.JSX.Element {
  return (
    <div className="space-y-3 pt-3 border-t border-slate-100">
      <h4 className="text-sm font-bold text-slate-800">
        Rota Profile, Contract &amp; Clinical Registration (NMC / WTR)
      </h4>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">
            Contract Type
          </Label>
          <Controller
            control={control}
            name="contractType"
            render={({ field }) => (
              <Select
                value={field.value || "none"}
                onValueChange={(v) => field.onChange(v === "none" ? null : v)}
              >
                <SelectTrigger className="w-full rounded-xl bg-white border-slate-200">
                  <SelectValue placeholder="Select contract type" />
                </SelectTrigger>
                <SelectContent className="bg-white rounded-xl">
                  <SelectItem value="none">Not specified</SelectItem>
                  <SelectItem value="Full-time">Full-time</SelectItem>
                  <SelectItem value="Part-time">Part-time</SelectItem>
                  <SelectItem value="Bank">Bank</SelectItem>
                  <SelectItem value="Zero-hours">Zero-hours</SelectItem>
                  <SelectItem value="Agency">Agency</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">
            Contracted Hours / Week
          </Label>
          <Input
            type="number"
            step="0.25"
            min={0}
            max={168}
            value={contractedHoursRaw}
            onChange={(e) => onContractedHoursRawChange(e.target.value)}
            placeholder="e.g. 37.5 (leave blank for Bank / zero-hours)"
            errorMessage={errors.contractedHoursPerWeek?.message}
            className="rounded-xl border-slate-200"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">
            Default Operational Rota Role
          </Label>
          <Controller
            control={control}
            name="defaultOperationalRole"
            render={({ field }) => (
              <Select
                value={field.value || "none"}
                onValueChange={(v) => field.onChange(v === "none" ? null : v)}
              >
                <SelectTrigger className="w-full rounded-xl bg-white border-slate-200">
                  <SelectValue placeholder="Select operational role" />
                </SelectTrigger>
                <SelectContent className="bg-white rounded-xl">
                  <SelectItem value="none">Use RBAC Role Default</SelectItem>
                  {STANDARD_OPERATIONAL_ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {role.replace(/([a-z])([A-Z])/g, "$1 $2")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">
            UK NMC PIN (Registered Nurses)
          </Label>
          <Input
            {...register("nmcPin")}
            placeholder="e.g. 14B0231E"
            maxLength={8}
            errorMessage={errors.nmcPin?.message}
            className="rounded-xl border-slate-200 uppercase"
          />
        </div>

        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">
            NMC PIN Expiry Date
          </Label>
          <DatePicker
            value={nmcPinExpiryValue}
            onChange={(d) =>
              setValue("nmcPinExpiry", d ? format(d, "yyyy-MM-dd") : null)
            }
            placeholder="Select NMC expiry..."
            errorMessage={errors.nmcPinExpiry?.message}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-md font-bold text-slate-800">
            NMC Revalidation Date
          </Label>
          <DatePicker
            value={nmcRevalidationDateValue}
            onChange={(d) =>
              setValue(
                "nmcRevalidationDate",
                d ? format(d, "yyyy-MM-dd") : null,
              )
            }
            placeholder="Select revalidation date..."
            errorMessage={errors.nmcRevalidationDate?.message}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-6 pt-1">
        <Controller
          control={control}
          name="wtrOptOut"
          render={({ field }) => (
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <Checkbox
                checked={Boolean(field.value)}
                onCheckedChange={(v) => field.onChange(Boolean(v))}
              />
              Signed 48h WTR Opt-Out
            </label>
          )}
        />

        <Controller
          control={control}
          name="isBankStaff"
          render={({ field }) => (
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <Checkbox
                checked={Boolean(field.value)}
                onCheckedChange={(v) => field.onChange(Boolean(v))}
              />
              Internal Bank Pool Staff
            </label>
          )}
        />

        <Controller
          control={control}
          name="isDriver"
          render={({ field }) => (
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <Checkbox
                checked={Boolean(field.value)}
                onCheckedChange={(v) => field.onChange(Boolean(v))}
              />
              Driver (Community / Transport)
            </label>
          )}
        />
      </div>
    </div>
  );
}
