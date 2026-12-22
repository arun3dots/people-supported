import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AuthAccessBadRequestError,
  AuthAccessConflictError,
  AuthAccessForbiddenError,
  AuthAccessMfaAssuranceError,
  AuthAccessNotFoundError,
  AuthAccessUnauthorizedError,
} from '@repo/auth-access-sdk';
import { EMPTY_ROLE_PERMISSIONS } from '@repo/schema';
import { CognitoMfaAssuranceException } from '../../auth/cognito/cognito-mfa.util';
import type { AuthenticatedUser } from '../../common/interfaces/request.interface';

export class AccessConflictException extends ConflictException {
  constructor() {
    super('Access policy changed. Reload the console and retry.');
  }
}

export function mapAuthAccessError(error: unknown): never {
  if (error instanceof HttpException) {
    throw error;
  }
  if (error instanceof AuthAccessBadRequestError) {
    throw new BadRequestException(error.message);
  }
  if (error instanceof AuthAccessMfaAssuranceError) {
    throw new CognitoMfaAssuranceException();
  }
  if (error instanceof AuthAccessUnauthorizedError) {
    throw new UnauthorizedException(error.message);
  }
  if (error instanceof AuthAccessForbiddenError) {
    throw new ForbiddenException(error.message);
  }
  if (error instanceof AuthAccessNotFoundError) {
    throw new NotFoundException(error.message);
  }
  if (error instanceof AuthAccessConflictError) {
    throw new AccessConflictException();
  }
  throw new ServiceUnavailableException(
    'Access policy is temporarily unavailable.',
  );
}

export function applySupportedLivingPermissions(
  user: AuthenticatedUser,
  granted: string[],
) {
  const hasRisk = (action: string) =>
    granted.includes(`riskAssessments.${action}`);
  const hasRota = (action: string) => granted.includes(`rota.${action}`);
  user.permissions = {
    ...(user.permissions ?? EMPTY_ROLE_PERMISSIONS),
    riskAssessments: {
      read: hasRisk('read'),
      write: hasRisk('write'),
      delete: hasRisk('delete'),
      approve: hasRisk('approve'),
      manageTemplates: hasRisk('manageTemplates'),
    },
    rota: {
      read: hasRota('read'),
      write: hasRota('write'),
      publish: hasRota('publish'),
      delete: hasRota('delete'),
      overrideCompliance: hasRota('overrideCompliance'),
      manageRequests: hasRota('manageRequests'),
      manageAgency: hasRota('manageAgency'),
      managePolicy: hasRota('managePolicy'),
    },
  };
}
