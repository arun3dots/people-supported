"use client";

import React, { useEffect } from "react";
import { format } from "date-fns";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  updateStaffSchema,
  type UpdateStaffDTO,
  getStaffPhoneValidationError,
  isOptionalStaffPhoneValid,
} from "@repo/schema";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
  Input,
  Label,
  DatePicker,
} from "@repo/ui/components/ui";
import { User, Phone, Briefcase } from "lucide-react";
import { useToast } from "@repo/ui/hooks";
import { StaffMember } from "../../../../../../../lib/types/staff";
import { useUpdateStaffMutation } from "../../../../../../../lib/queries/staff/useUpdateStaffMutation";
import { useGetRolesListQuery } from "../../../../../../../lib/queries/role/useGetRolesListQuery";
import { useGetDepartmentsQuery } from "../../../../../../../lib/queries/department/useDepartments";
import { StaffEditKinFields } from "./StaffEditKinFields";
import { StaffEditEmploymentFields } from "./StaffEditEmploymentFields";
import {
  buildStaffEditDefaults,
  buildStaffEditPayload,
} from "./staffEditForm.util";

interface StaffEditFormProps {
  staff: StaffMember;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: "contact" | "employment" | "all";
}

export function StaffEditForm({
  staff,
  open,
  onOpenChange,
  mode = "all",
}: StaffEditFormProps) {
  const { toast } = useToast();
  const mutation = useUpdateStaffMutation(staff.id);
  const { data: roles } = useGetRolesListQuery();
  const { data: departments } = useGetDepartmentsQuery();

  const availableRoles = React.useMemo(
    () =>
      (roles || []).filter(
        (r) =>
          r.name?.toLowerCase() !== "superadmin" &&
          r.name?.toLowerCase() !== "resident",
      ),
    [roles],
  );

  const initialKin =
    (staff.emergencyContacts?.[0] as Record<string, string | undefined>) || {};
  const [kinName, setKinName] = React.useState(initialKin.name || "");
  const [kinRelation, setKinRelation] = React.useState(
    initialKin.relation || "",
  );
  const [kinPhone, setKinPhone] = React.useState(initialKin.phone || "");
  const [kinEmail, setKinEmail] = React.useState(initialKin.email || "");
  const [kinPhoneError, setKinPhoneError] = React.useState<string | null>(null);
  const [contractedHoursRaw, setContractedHoursRaw] = React.useState(
    staff.contractedHoursPerWeek != null
      ? String(staff.contractedHoursPerWeek)
      : "",
  );

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<UpdateStaffDTO>({
    resolver: zodResolver(updateStaffSchema),
    defaultValues: buildStaffEditDefaults(staff),
  });

  const dobValue = watch("dob");
  const startDateValue = watch("startDate");
  const dbsExpiryDateValue = watch("dbsExpiryDate");
  const nmcPinExpiryValue = watch("nmcPinExpiry");
  const nmcRevalidationDateValue = watch("nmcRevalidationDate");

  useEffect(() => {
    if (open) {
      const k =
        (staff.emergencyContacts?.[0] as Record<string, string | undefined>) ||
        {};
      setKinName(k.name || "");
      setKinRelation(k.relation || "");
      setKinPhone(k.phone || "");
      setKinEmail(k.email || "");
      setKinPhoneError(null);
      setContractedHoursRaw(
        staff.contractedHoursPerWeek != null
          ? String(staff.contractedHoursPerWeek)
          : "",
      );
      reset(buildStaffEditDefaults(staff));
    }
  }, [staff, open, reset]);

  const onFormSubmit = (data: UpdateStaffDTO) => {
    const kinErr = getStaffPhoneValidationError(
      kinPhone,
      false,
      "Next of Kin phone number",
    );
    if (kinErr) {
      setKinPhoneError(kinErr);
      toast({ variant: "destructive", title: "Validation Error", description: kinErr });
      return;
    }
    setKinPhoneError(null);

    const payload = buildStaffEditPayload({
      data,
      staff,
      contractedHoursRaw,
      kin: { name: kinName, relation: kinRelation, phone: kinPhone, email: kinEmail },
    });

    mutation.mutate(payload, {
      onSuccess: () => {
        toast({ title: "Success", description: "Staff details updated successfully" });
        onOpenChange(false);
      },
      onError: (err: unknown) => {
        toast({
          variant: "destructive",
          title: "Error",
          description:
            err instanceof Error ? err.message : "Failed to update staff details",
        });
      },
    });
  };

  const onFormError = (formErrors: FieldErrors<UpdateStaffDTO>) => {
    const firstKey = Object.keys(formErrors)[0] as keyof UpdateStaffDTO | undefined;
    if (firstKey && formErrors[firstKey]) {
      toast({
        variant: "destructive",
        title: "Validation Error",
        description:
          formErrors[firstKey]?.message || `Please check the ${firstKey} field.`,
      });
    }
  };

  const showContact = mode === "all" || mode === "contact";
  const showEmployment = mode === "all" || mode === "employment";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="2xl" className="flex flex-col max-h-[90vh]">
        <DialogHeader className="pb-4 border-b border-slate-100 shrink-0">
          <DialogTitle className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <User className="w-5 h-5 text-emerald-700" />
            Edit Staff Details — {staff.fullName}
          </DialogTitle>
          <DialogDescription className="text-md text-slate-500">
            Update contact, employment, contracted hours, and clinical registration details.
          </DialogDescription>
        </DialogHeader>

        <form
          noValidate
          onSubmit={handleSubmit(onFormSubmit, onFormError)}
          className="flex-1 overflow-y-auto pr-2 py-4 space-y-6"
        >
          {showContact && (
            <div className="space-y-4">
              <h3 className="text-md font-bold flex items-center gap-2 text-emerald-800 border-b border-slate-100 pb-2">
                <Phone className="w-4 h-4" /> Personal &amp; Contact Information
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-1">
                <div className="space-y-1">
                  <Label className="text-md font-bold text-slate-800">First Name</Label>
                  <Input {...register("firstName")} placeholder="First name" className="rounded-xl border-slate-200" />
                </div>
                <div className="space-y-1">
                  <Label className="text-md font-bold text-slate-800">Middle Name</Label>
                  <Input {...register("middleName")} placeholder="Optional" className="rounded-xl border-slate-200" />
                </div>
                <div className="space-y-1">
                  <Label className="text-md font-bold text-slate-800">Last Name</Label>
                  <Input {...register("lastName")} placeholder="Last name" className="rounded-xl border-slate-200" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                <div className="space-y-1">
                  <Label className="text-md font-bold text-slate-800">Email Address</Label>
                  <Input {...register("email")} errorMessage={errors.email?.message} className="rounded-xl border-slate-200" />
                </div>
                <div className="space-y-1">
                  <Label className="text-md font-bold text-slate-800">Phone Number</Label>
                  <Input type="tel" {...register("phone")} placeholder="e.g. +44 7700 900077" errorMessage={errors.phone?.message} className="rounded-xl border-slate-200" />
                </div>
                <div className="space-y-1">
                  <Label className="text-md font-bold text-slate-800">Date of Birth</Label>
                  <DatePicker variant="dob" value={dobValue} onChange={(d) => setValue("dob", d ? format(d, "yyyy-MM-dd") : "")} placeholder="Select date of birth..." errorMessage={errors.dob?.message} />
                </div>
                <div className="space-y-1">
                  <Label className="text-md font-bold text-slate-800">Home Address</Label>
                  <Input {...register("address")} errorMessage={errors.address?.message} placeholder="Street, city, postcode" className="rounded-xl border-slate-200" />
                </div>
              </div>

              <StaffEditKinFields
                kinName={kinName}
                setKinName={setKinName}
                kinRelation={kinRelation}
                setKinRelation={setKinRelation}
                kinPhone={kinPhone}
                setKinPhone={(v) => {
                  setKinPhone(v);
                  if (kinPhoneError && isOptionalStaffPhoneValid(v)) setKinPhoneError(null);
                }}
                kinEmail={kinEmail}
                setKinEmail={setKinEmail}
                kinPhoneError={kinPhoneError}
              />
            </div>
          )}

          {showEmployment && (
            <div className="space-y-4">
              <h3 className="text-md font-bold flex items-center gap-2 text-emerald-800 border-b border-slate-100 pb-2">
                <Briefcase className="w-4 h-4" /> Employment &amp; Rota Details
              </h3>
              <StaffEditEmploymentFields
                control={control}
                register={register}
                errors={errors}
                roles={availableRoles}
                departments={departments}
                startDateValue={startDateValue}
                dbsExpiryDateValue={dbsExpiryDateValue}
                nmcPinExpiryValue={nmcPinExpiryValue}
                nmcRevalidationDateValue={nmcRevalidationDateValue}
                contractedHoursRaw={contractedHoursRaw}
                onContractedHoursRawChange={setContractedHoursRaw}
                setValue={setValue}
              />
            </div>
          )}

          <DialogFooter className="pt-4 border-t border-slate-100 shrink-0 gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl">
              Cancel
            </Button>
            <Button type="submit" size="lg" variant="primary" disabled={mutation.isPending} className="rounded-xl">
              {mutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
