import type { z } from "@repo/schema";
import type { AuthAccessConfig } from "./config";
import {
  AuthAccessBadRequestError,
  AuthAccessConflictError,
  AuthAccessError,
  AuthAccessForbiddenError,
  AuthAccessMfaAssuranceError,
  AuthAccessNotFoundError,
  AuthAccessUnauthorizedError,
  AuthAccessUnavailableError,
} from "./errors";

export async function requestAuthAccess<T>(
  config: Pick<AuthAccessConfig, "origin" | "token" | "product">,
  options: {
    method?: "GET" | "POST";
    path: string;
    payload?: object;
    schema: z.ZodType<T>;
    timeoutMs?: number;
  },
): Promise<T> {
  const method = options.method ?? "POST";
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.token}`,
  };
  let body: string | undefined;
  if (method === "POST") {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.payload ?? {});
  }

  try {
    const response = await fetch(
      `${config.origin}/internal/access/${config.product}/${options.path}`,
      {
        method,
        redirect: "error",
        headers,
        signal: AbortSignal.timeout(options.timeoutMs ?? 2_000),
        ...(body !== undefined ? { body } : {}),
      },
    );
    if (response.status === 400) {
      throw new AuthAccessBadRequestError();
    }
    if (response.status === 401) {
      const data = (await response.json().catch(() => null)) as {
        code?: unknown;
      } | null;
      if (data?.code === "MFA_ASSURANCE_REQUIRED") {
        throw new AuthAccessMfaAssuranceError();
      }
      throw new AuthAccessUnauthorizedError();
    }
    if (response.status === 403) {
      throw new AuthAccessForbiddenError();
    }
    if (response.status === 404) {
      throw new AuthAccessNotFoundError();
    }
    if (response.status === 409) {
      throw new AuthAccessConflictError();
    }
    if (!response.ok) {
      throw new AuthAccessUnavailableError("Unexpected access response.");
    }
    return options.schema.parse(await response.json());
  } catch (error) {
    if (error instanceof AuthAccessError) {
      throw error;
    }
    throw new AuthAccessUnavailableError();
  }
}
