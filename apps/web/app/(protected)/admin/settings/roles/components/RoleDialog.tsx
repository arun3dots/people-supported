"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import type { CreateRoleDTO } from "@repo/schema";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  Button,
} from "@repo/ui/components/ui";
import { ArrowRight, ArrowLeft } from "lucide-react";
import { cn } from "@repo/ui/lib/utils";
import { RoleMember } from "../../../../../../lib/types/role";
import { AddRoleStep1 } from "./roleWizard/AddRoleStep1";
import { AddRoleStep2 } from "./roleWizard/AddRoleStep2";
import { AddRoleStep3 } from "./roleWizard/AddRoleStep3";
import { AddRoleStep4 } from "./roleWizard/AddRoleStep4";
import { AddRoleSuccess } from "./roleWizard/AddRoleSuccess";
import {
  buildDefaultRoleFormValues,
  buildRoleSubmitPayload,
  type RoleDialogFormValues,
} from "./roleWizard/role-permissions.util";

type WizardStep = 1 | 2 | 3 | 4;

interface RoleDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: CreateRoleDTO) => Promise<unknown> | void;
  initialData?: RoleMember | null;
  title?: string;
  isLoading?: boolean;
}

const STEPS_LIST: ReadonlyArray<{ num: WizardStep; label: string }> = [
  { num: 1, label: "Basic Info" },
  { num: 2, label: "Permissions" },
  { num: 3, label: "Module Access" },
  { num: 4, label: "Review" },
];

export function RoleDialog({
  isOpen,
  onOpenChange,
  onSubmit,
  initialData,
  isLoading,
}: RoleDialogProps) {
  const [step, setStep] = useState<WizardStep>(1);
  const [isSuccess, setIsSuccess] = useState(false);

  const form = useForm<RoleDialogFormValues>({
    defaultValues: buildDefaultRoleFormValues(null),
  });

  const { handleSubmit, reset, watch } = form;
  const formData = watch();

  useEffect(() => {
    if (isOpen) {
      setIsSuccess(false);
      setStep(1);
      reset(buildDefaultRoleFormValues(initialData));
    }
  }, [initialData, isOpen, reset]);

  const handleClose = () => {
    setIsSuccess(false);
    setStep(1);
    onOpenChange(false);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (step === 1) {
      const roleName = String(form.getValues("name") ?? "").trim();
      if (!roleName) {
        form.setError("name", {
          type: "required",
          message: "Role name is required",
        });
        return;
      }
      form.clearErrors("name");
      form.setValue("name", roleName);
    }

    if (step === 3) {
      const data = form.getValues();
      const rotaActions = data.granularPermissions?.rota ?? [];
      const rotaLevel = data.moduleLevels?.rota;
      if (rotaLevel === "No Access" && rotaActions.length > 0) {
        form.setError("root.permissions", {
          type: "validate",
          message: "Rota Management has no access but permissions are selected.",
        });
        return;
      }
      if (rotaActions.length > 0 && !rotaActions.includes("read")) {
        form.setError("root.permissions", {
          type: "validate",
          message: "View Rotas & Schedules permission is required for any selected Rota permission.",
        });
        return;
      }
      form.clearErrors("root.permissions");
    }

    setStep((prev) => (prev < 4 ? ((prev + 1) as WizardStep) : prev));
  };

  const handleFinalSubmit = async (data: RoleDialogFormValues) => {
    if (step !== 4) return;
    const roleName = String(data.name ?? "").trim();
    if (!roleName) {
      form.setError("name", {
        type: "required",
        message: "Role name is required",
      });
      setStep(1);
      return;
    }
    const rotaActions = data.granularPermissions?.rota ?? [];
    if (rotaActions.length > 0 && !rotaActions.includes("read")) {
      form.setError("root.permissions", {
        type: "validate",
        message: "View Rotas & Schedules permission is required for any selected Rota permission.",
      });
      setStep(3);
      return;
    }

    const payload = buildRoleSubmitPayload(roleName, data);
    try {
      await onSubmit(payload);
      setIsSuccess(true);
    } catch {
      // API error toast is displayed; keep modal on current review step
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent size={isSuccess ? "md" : "xl"}>
        {!isSuccess ? (
          <>
            <DialogHeader className="pb-1">
              <DialogTitle className="text-xl font-semibold text-slate-900 text-left">
                {initialData ? `Edit Role: ${initialData.name}` : "Add New Role"}
              </DialogTitle>
              <p className="text-sm text-slate-600 text-left">
                Define the role details and module access permissions.
              </p>
            </DialogHeader>

            <div className="py-3 mb-2">
              <div className="flex items-center justify-between relative px-6">
                <div className="absolute top-4 left-14 right-14 h-px bg-slate-200 -z-0" />
                {STEPS_LIST.map((s) => {
                  const isActive = step === s.num;
                  const isDone = step > s.num;
                  return (
                    <div
                      key={s.num}
                      onClick={() => {
                        if (s.num === 1) {
                          setStep(1);
                          return;
                        }
                        const roleName = String(form.getValues("name") ?? "").trim();
                        if (!roleName) {
                          form.setError("name", {
                            type: "required",
                            message: "Role name is required",
                          });
                          setStep(1);
                          return;
                        }
                        setStep(s.num);
                      }}
                      className="flex flex-col items-center gap-2 z-10 cursor-pointer group"
                    >
                      <div
                        className={cn(
                          "size-8 rounded-full flex items-center justify-center text-sm font-semibold transition-all",
                          isDone
                            ? "bg-emerald-700 text-white"
                            : isActive
                              ? "bg-emerald-700 text-white ring-4 ring-emerald-700/15"
                              : "bg-slate-100 text-slate-400",
                        )}
                      >
                        {s.num}
                      </div>
                      <span
                        className={cn(
                          "text-sm font-semibold transition-colors",
                          isActive || isDone ? "text-slate-900" : "text-slate-400",
                        )}
                      >
                        {s.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (step === 4) {
                  void handleSubmit(handleFinalSubmit)(e);
                }
              }}
              className="space-y-6"
            >
              {step === 1 && <AddRoleStep1 form={form} />}
              {step === 2 && <AddRoleStep2 form={form} />}
              {step === 3 && <AddRoleStep3 form={form} />}
              {step === 4 && (
                <AddRoleStep4
                  formData={formData}
                  onGoToStep={(st) => setStep(st)}
                />
              )}

              <DialogFooter className="flex flex-row items-center justify-between gap-3 pt-2">
                {step > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() =>
                      setStep((s) => (s > 1 ? ((s - 1) as WizardStep) : 1))
                    }
                    className="rounded-xl px-6"
                  >
                    <ArrowLeft className="size-4 mr-2" /> Back
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={handleClose}
                    className="rounded-xl px-6"
                  >
                    Cancel
                  </Button>
                )}

                {step < 4 ? (
                  <Button
                    type="button"
                    size="lg"
                    onClick={handleNext}
                    className="rounded-xl px-7 ml-auto"
                  >
                    Next <ArrowRight className="size-4 ml-2" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    size="lg"
                    disabled={isLoading}
                    className="rounded-xl px-8 ml-auto"
                  >
                    {isLoading ? "Saving..." : "Confirm"}{" "}
                    <ArrowRight className="size-4 ml-2" />
                  </Button>
                )}
              </DialogFooter>
            </form>
          </>
        ) : (
          <AddRoleSuccess roleName={formData.name} onClose={handleClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}
