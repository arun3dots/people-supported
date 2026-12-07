export class AuthAccessError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class AuthAccessBadRequestError extends AuthAccessError {
  constructor(message = "Invalid access request.") {
    super(message, 400);
  }
}

export class AuthAccessUnauthorizedError extends AuthAccessError {
  constructor(message = "Central authentication rejected.") {
    super(message, 401);
  }
}

export class AuthAccessMfaAssuranceError extends AuthAccessError {
  constructor(message = "Multi-factor authentication verification required.") {
    super(message, 401, "MFA_ASSURANCE_REQUIRED");
  }
}

export class AuthAccessForbiddenError extends AuthAccessError {
  constructor(message = "Central access denied.") {
    super(message, 403);
  }
}

export class AuthAccessNotFoundError extends AuthAccessError {
  constructor(message = "Access record unavailable.") {
    super(message, 404);
  }
}

export class AuthAccessConflictError extends AuthAccessError {
  constructor(message = "Access policy changed. Reload and retry.") {
    super(message, 409);
  }
}

export class AuthAccessUnavailableError extends AuthAccessError {
  constructor(message = "Access policy is temporarily unavailable.") {
    super(message, 503);
  }
}
