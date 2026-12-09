import { z } from "zod";
import { authUserSchema } from "./auth";
import { accessOAuthAppSchema, accessOAuthIdentitySchema } from "./auth-access";

export const accessDirectChallengeNameSchema = z.enum([
  "NEW_PASSWORD_REQUIRED",
  "MFA_SETUP",
  "SOFTWARE_TOKEN_MFA",
]);

export const accessDirectLoginSchema = z
  .object({
    app: accessOAuthAppSchema.default("web"),
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(256),
  })
  .strict();

export const accessDirectRespondSchema = z
  .object({
    app: accessOAuthAppSchema.default("web"),
    challengeToken: z.string().min(16).max(8192),
    newPassword: z.string().min(8).max(256).optional(),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Enter the 6-digit authenticator code")
      .optional(),
  })
  .strict();

export const accessDirectForgotPasswordSchema = z
  .object({
    app: accessOAuthAppSchema.default("web"),
    email: z.string().trim().email().max(254),
  })
  .strict();

export const accessDirectConfirmForgotPasswordSchema = z
  .object({
    app: accessOAuthAppSchema.default("web"),
    email: z.string().trim().email().max(254),
    code: z.string().trim().min(4).max(16),
    newPassword: z.string().min(8).max(256),
  })
  .strict();

export const accessDirectAuthResultSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.literal("AUTHENTICATED"),
      identity: accessOAuthIdentitySchema,
    })
    .strict(),
  z
    .object({
      status: z.literal("CHALLENGE"),
      challenge: accessDirectChallengeNameSchema,
      challengeToken: z.string().min(16).max(8192),
      totpSecret: z.string().min(8).max(256).optional(),
      otpAuthUri: z.string().min(16).max(1024).optional(),
    })
    .strict(),
]);

export const accessDirectOkSchema = z.object({ ok: z.literal(true) }).strict();

export const cognitoDirectLoginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").max(254),
  password: z.string().min(1, "Password is required").max(256),
});

export const cognitoDirectRespondSchema = z.object({
  challengeToken: z.string().min(16).max(8192),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(256).optional(),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter a 6-digit authenticator code")
    .optional(),
});

export const cognitoDirectForgotPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").max(254),
});

export const cognitoDirectConfirmForgotPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").max(254),
  code: z.string().trim().min(4, "Verification code is required").max(16),
  newPassword: z.string().min(8, "Password must be at least 8 characters").max(256),
});

export const cognitoDirectClientResultSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("AUTHENTICATED"),
    user: authUserSchema,
  }),
  z.object({
    status: z.literal("CHALLENGE"),
    challenge: accessDirectChallengeNameSchema,
    challengeToken: z.string(),
    totpSecret: z.string().optional(),
    qrCodeDataUrl: z.string().optional(),
  }),
]);

export type AccessDirectChallengeName = z.infer<
  typeof accessDirectChallengeNameSchema
>;
export type AccessDirectLogin = z.infer<typeof accessDirectLoginSchema>;
export type AccessDirectRespond = z.infer<typeof accessDirectRespondSchema>;
export type AccessDirectForgotPassword = z.infer<
  typeof accessDirectForgotPasswordSchema
>;
export type AccessDirectConfirmForgotPassword = z.infer<
  typeof accessDirectConfirmForgotPasswordSchema
>;
export type AccessDirectAuthResult = z.infer<typeof accessDirectAuthResultSchema>;
export type AccessDirectOk = z.infer<typeof accessDirectOkSchema>;
export type CognitoDirectLoginDTO = z.infer<typeof cognitoDirectLoginSchema>;
export type CognitoDirectRespondDTO = z.infer<typeof cognitoDirectRespondSchema>;
export type CognitoDirectForgotPasswordDTO = z.infer<
  typeof cognitoDirectForgotPasswordSchema
>;
export type CognitoDirectConfirmForgotPasswordDTO = z.infer<
  typeof cognitoDirectConfirmForgotPasswordSchema
>;
export type CognitoDirectClientResultDTO = z.infer<
  typeof cognitoDirectClientResultSchema
>;
