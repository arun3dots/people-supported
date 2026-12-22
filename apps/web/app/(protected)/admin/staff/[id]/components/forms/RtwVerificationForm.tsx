"use client";

import React, { useEffect, useState } from "react";
import { format } from "date-fns";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Button,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/ui";
import { Briefcase, ExternalLink, Fingerprint, Globe } from "lucide-react";
import { useToast } from "@repo/ui/hooks";
import { cn } from "@repo/ui/lib/utils";
import {
  useUploadComplianceDocumentMutation,
  useUpsertRtwMutation,
  type RtwRecord,
} from "../../../../../../../lib/queries/staff/useComplianceQueries";
import { FileUploadField } from "./FileUploadField";
import {
  DOCUMENT_TYPES,
  buildRtwDefaults,
  rtwSchema,
  type RtwFormValues,
} from "./rtwVerification.schema";

interface RtwVerificationFormProps {
  staffId: string;
  staffName: string;
  existing?: RtwRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RtwVerificationForm({
  staffId,
  staffName,
  existing,
  open,
  onOpenChange,
}: RtwVerificationFormProps): React.JSX.Element {
  const { toast } = useToast();
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<RtwFormValues>({
    resolver: zodResolver(rtwSchema),
    defaultValues: buildRtwDefaults(existing),
  });

  const verificationType = watch("verificationType");
  const documentType = watch("documentType");
  const rtwStatus = watch("rtwStatus");
  const issueDateValue = watch("issueDate");
  const expiryDateValue = watch("expiryDate");
  const verificationDateValue = watch("verificationDate");

  useEffect(() => {
    if (open) {
      reset(buildRtwDefaults(existing));
      setDocumentFile(null);
    }
  }, [existing, open, reset]);

  const mutation = useUpsertRtwMutation(staffId);
  const uploadMutation = useUploadComplianceDocumentMutation(staffId);

  const onFormSubmit = async (data: RtwFormValues) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const parsedMaxHours =
        data.maxHoursPerWeek && data.maxHoursPerWeek.trim() !== ""
          ? Number(data.maxHoursPerWeek)
          : null;
      await mutation.mutateAsync({ ...data, maxHoursPerWeek: parsedMaxHours });
      if (documentFile) {
        await uploadMutation.mutateAsync({ file: documentFile, domain: "rtw" });
      }
      toast({
        title: "Success",
        description: "Right to Work verification saved successfully",
      });
      onOpenChange(false);
    } catch (err: unknown) {
      toast({
        variant: "destructive",
        title: "Error",
        description:
          err instanceof Error ? err.message : "Failed to save RTW verification",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isPending =
    isSubmitting || mutation.isPending || uploadMutation.isPending;

  const pathTabs = [
    { key: "Manual" as const, label: "Manual", icon: <Briefcase className="w-4 h-4" /> },
    { key: "ShareCode" as const, label: "Share Code", icon: <Globe className="w-4 h-4" /> },
    { key: "IDVT" as const, label: "Digital (IDVT)", icon: <Fingerprint className="w-4 h-4" /> },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="2xl" className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-primary" />
            Right to Work Verification — {staffName}
          </DialogTitle>
          <DialogDescription>
            Complete verification and optionally set a Student Visa weekly hour
            cap enforced by the Rota engine.
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit(onFormSubmit)} className="space-y-4">
          <div className="flex gap-2 p-1 bg-slate-100 rounded-xl">
            {pathTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setValue("verificationType", tab.key)}
                className={cn(
                  "flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-sm font-medium transition-all cursor-pointer",
                  verificationType === tab.key
                    ? "bg-white text-emerald-800 shadow-xs border border-emerald-200"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                {tab.icon} {tab.label}
              </button>
            ))}
          </div>

          {verificationType === "Manual" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
              <div className="space-y-1">
                <Label required className="text-md font-bold text-slate-800">Document Type</Label>
                <Select value={documentType} onValueChange={(v) => setValue("documentType", v)}>
                  <SelectTrigger className={cn(errors.documentType && "border-rose-500")}>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    {DOCUMENT_TYPES.map((dt) => (
                      <SelectItem key={dt} value={dt}>{dt}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label required className="text-md font-bold text-slate-800">Document Number</Label>
                <Input {...register("documentNumber")} placeholder="GBR-123456" errorMessage={errors.documentNumber?.message} />
              </div>
              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">Issue Date</Label>
                <DatePicker value={issueDateValue} onChange={(d) => setValue("issueDate", d ? format(d, "yyyy-MM-dd") : "")} maxDate={new Date()} placeholder="Select issue date..." />
              </div>
              <div className="space-y-1">
                <Label className="text-md font-bold text-slate-800">Expiry Date</Label>
                <DatePicker value={expiryDateValue} onChange={(d) => setValue("expiryDate", d ? format(d, "yyyy-MM-dd") : "")} minDate={new Date()} placeholder="Select expiry date..." />
              </div>
            </div>
          )}

          {verificationType === "ShareCode" && (
            <div className="space-y-2">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
                <div className="space-y-1">
                  <Label required className="text-md font-bold text-slate-800">Share Code (9 chars)</Label>
                  <Input {...register("shareCode")} onChange={(e) => setValue("shareCode", e.target.value.toUpperCase())} placeholder="ABC123DEF" maxLength={9} errorMessage={errors.shareCode?.message} />
                </div>
                <div className="space-y-1">
                  <Label className="text-md font-bold text-slate-800">Expiry Date</Label>
                  <DatePicker value={expiryDateValue} onChange={(d) => setValue("expiryDate", d ? format(d, "yyyy-MM-dd") : "")} minDate={new Date()} placeholder="Select expiry date..." />
                </div>
              </div>
              <a href="https://www.gov.uk/view-right-to-work" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-emerald-700 hover:underline">
                <ExternalLink className="w-4 h-4" /> Open GOV.UK Employer Portal
              </a>
            </div>
          )}

          {verificationType === "IDVT" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
              <div className="space-y-1">
                <Label required className="text-md font-bold text-slate-800">IDVT Provider</Label>
                <Input {...register("idvtProvider")} placeholder="e.g. Yoti, Post Office" errorMessage={errors.idvtProvider?.message} />
              </div>
              <div className="space-y-1">
                <Label required className="text-md font-bold text-slate-800">Transaction Reference</Label>
                <Input {...register("transactionRef")} placeholder="TXN-789" errorMessage={errors.transactionRef?.message} />
              </div>
            </div>
          )}

          <div className="border-t border-slate-100 pt-3 grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1">
            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">Verification Date</Label>
              <DatePicker value={verificationDateValue} onChange={(d) => setValue("verificationDate", d ? format(d, "yyyy-MM-dd") : "")} maxDate={new Date()} placeholder="Select verification date..." errorMessage={errors.verificationDate?.message} />
            </div>
            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">Status</Label>
              <Select value={rtwStatus} onValueChange={(v) => setValue("rtwStatus", v)}>
                <SelectTrigger className="bg-white"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-white">
                  <SelectItem value="Pending">Pending</SelectItem>
                  <SelectItem value="Verified">Verified</SelectItem>
                  <SelectItem value="Expired">Expired</SelectItem>
                  <SelectItem value="Requires Follow-up">Requires Follow-up</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">Visa Weekly Hour Cap (Optional)</Label>
              <Input type="number" step="0.5" min={0} max={168} {...register("maxHoursPerWeek")} placeholder="e.g. 20 (Student Visa cap)" errorMessage={errors.maxHoursPerWeek?.message} />
            </div>
            <div className="space-y-1">
              <Label className="text-md font-bold text-slate-800">Work Restrictions</Label>
              <Input {...register("workRestrictions")} placeholder="e.g. Term-time max 20hrs/week" errorMessage={errors.workRestrictions?.message} />
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3">
            <FileUploadField
              label="Supporting Document"
              existingUrl={existing?.documentUrl}
              onFileSelect={setDocumentFile}
              staffId={staffId}
              documentTitle={`Right to Work — ${staffName}`}
              helpText="Upload passport scan, share code result, or IDVT certificate (PDF, JPG, PNG up to 10MB)"
            />
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" size="lg" variant="primary" disabled={isPending}>
              {isPending ? "Saving..." : "Save Verification"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
