import * as z from "zod";
import type { RtwRecord } from "../../../../../../../lib/queries/staff/useComplianceQueries";

export const DOCUMENT_TYPES = [
  "British Passport",
  "Irish Passport",
  "Birth Certificate + NI",
  "Biometric Residence Permit",
  "Biometric Residence Card",
  "Other",
] as const;

export const rtwSchema = z
  .object({
    verificationType: z.enum(["Manual", "ShareCode", "IDVT"]),
    documentType: z.string().optional(),
    documentNumber: z.string().optional(),
    issueDate: z.string().optional(),
    expiryDate: z.string().optional(),
    shareCode: z.string().optional(),
    idvtProvider: z.string().optional(),
    transactionRef: z.string().optional(),
    rtwStatus: z.string().min(1, "Status is required"),
    verificationDate: z.string().optional(),
    workRestrictions: z.string().optional(),
    maxHoursPerWeek: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.verificationType === "Manual") {
      if (!data.documentType) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Document type is required",
          path: ["documentType"],
        });
      }
      if (!data.documentNumber) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Document number is required",
          path: ["documentNumber"],
        });
      }
    }
    if (
      data.verificationType === "ShareCode" &&
      (!data.shareCode || data.shareCode.length < 9)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Valid 9-character share code required",
        path: ["shareCode"],
      });
    }
    if (data.verificationType === "IDVT") {
      if (!data.idvtProvider) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Provider name is required",
          path: ["idvtProvider"],
        });
      }
      if (!data.transactionRef) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Transaction reference is required",
          path: ["transactionRef"],
        });
      }
    }
    if (data.verificationDate && new Date(data.verificationDate) > new Date()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Cannot be in the future",
        path: ["verificationDate"],
      });
    }
    if (data.maxHoursPerWeek && data.maxHoursPerWeek.trim() !== "") {
      const n = Number(data.maxHoursPerWeek);
      if (Number.isNaN(n) || n < 0 || n > 168) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter hours between 0 and 168",
          path: ["maxHoursPerWeek"],
        });
      }
    }
  });

export type RtwFormValues = z.infer<typeof rtwSchema>;

export function buildRtwDefaults(existing?: RtwRecord | null): RtwFormValues {
  return {
    verificationType:
      (existing?.verificationType as "Manual" | "ShareCode" | "IDVT") ||
      "Manual",
    documentType: existing?.documentType || "",
    documentNumber: existing?.documentNumber || "",
    issueDate: existing?.issueDate?.substring(0, 10) || "",
    expiryDate: existing?.expiryDate?.substring(0, 10) || "",
    shareCode: existing?.shareCode || "",
    idvtProvider: existing?.idvtProvider || "",
    transactionRef: existing?.transactionRef || "",
    rtwStatus: existing?.rtwStatus || "Pending",
    verificationDate:
      existing?.verificationDate?.substring(0, 10) ||
      new Date().toISOString().substring(0, 10),
    workRestrictions: existing?.workRestrictions || "",
    maxHoursPerWeek:
      existing?.maxHoursPerWeek != null ? String(existing.maxHoursPerWeek) : "",
  };
}
