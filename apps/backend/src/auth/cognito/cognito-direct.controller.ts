import {
  Body,
  Controller,
  ForbiddenException,
  Header,
  HttpCode,
  NotFoundException,
  Optional,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  cognitoDirectConfirmForgotPasswordSchema,
  cognitoDirectForgotPasswordSchema,
  cognitoDirectLoginSchema,
  cognitoDirectRespondSchema,
  type AccessDirectAuthResult,
  type CognitoDirectClientResultDTO,
  type CognitoDirectConfirmForgotPasswordDTO,
  type CognitoDirectForgotPasswordDTO,
  type CognitoDirectLoginDTO,
  type CognitoDirectRespondDTO,
} from '@repo/schema';
import type { Request, Response } from 'express';
import * as QRCode from 'qrcode';
import { AuditService } from '../../audit/audit.service';
import { AccessClient } from '../../auth-access/integration/access-client';
import { ZodValidationPipe } from '../../common/pipes/zod.pipe';
import { isSecureCookieRequest } from '../auth-cookie.util';
import {
  CognitoConfig,
  isLoopbackHost,
  resolveAppForRequest,
  type CognitoAppTarget,
} from './cognito-config';
import { CognitoSessions } from './cognito-sessions.service';
import { setCognitoCookies } from './cognito.controller';

@Controller('auth/cognito/direct')
export class CognitoDirectController {
  constructor(
    private readonly config: CognitoConfig,
    private readonly sessions: CognitoSessions,
    private readonly audit: AuditService,
    @Optional() private readonly access?: AccessClient,
  ) {}

  private requireDirectTarget(req: Request): CognitoAppTarget {
    if (
      process.env.COGNITO_DIRECT_LOGIN_ENABLED !== 'true' ||
      !this.access?.delegatesOAuth()
    ) {
      throw new NotFoundException();
    }
    const settings = this.config.require();
    const target = this.config.resolveOrigin(req.get('origin'));
    if (!target) throw new ForbiddenException('Unexpected request origin.');
    const rawHost = req.get('host')?.split(',')[0]?.trim().toLowerCase();
    if (
      process.env.NODE_ENV === 'production' ||
      (rawHost && !isLoopbackHost(rawHost))
    ) {
      const hostTarget = resolveAppForRequest(settings, {
        get: (name: string) => req.get(name),
        query: { app: target.app },
      });
      if (hostTarget.app !== target.app) {
        throw new ForbiddenException('Cognito application host mismatch.');
      }
    }
    return target;
  }

  private async finalizeResult(
    result: AccessDirectAuthResult,
    target: CognitoAppTarget,
    req: Request,
    res: Response,
  ): Promise<CognitoDirectClientResultDTO> {
    if (result.status === 'CHALLENGE') {
      const qrCodeDataUrl =
        result.challenge === 'MFA_SETUP' && result.otpAuthUri
          ? await QRCode.toDataURL(result.otpAuthUri, { width: 220, margin: 1 })
          : undefined;
      return {
        status: 'CHALLENGE',
        challenge: result.challenge,
        challengeToken: result.challengeToken,
        ...(result.totpSecret ? { totpSecret: result.totpSecret } : {}),
        ...(qrCodeDataUrl ? { qrCodeDataUrl } : {}),
      };
    }

    const session = await this.sessions.create(
      {
        subject: result.identity.subject,
        authenticatedAt: new Date(result.identity.authenticatedAt),
        refreshToken: result.identity.refreshToken,
        mfaVerified: result.identity.mfaVerified,
        ...(result.identity.email ? { email: result.identity.email } : {}),
        ...(result.identity.emailVerified !== undefined
          ? { emailVerified: result.identity.emailVerified }
          : {}),
      },
      { app: target.app, requireSuperAdmin: target.app === 'superadmin' },
    );

    if (session.user.tenantId) {
      await this.audit
        .emitAuth({
          actionType: 'LOGIN',
          userId: session.user.userId,
          tenantId: session.user.tenantId,
          entityType: 'User',
          entityId: session.user.userId,
          ipAddress: req.ip,
          userAgent: req.headers['user-agent'],
          metadata: { provider: 'cognito-direct', app: target.app },
        })
        .catch(() => {});
    }

    setCognitoCookies(
      res,
      isSecureCookieRequest(req, target.secure),
      session,
      req,
    );
    return {
      status: 'AUTHENTICATED',
      user: {
        id: session.user.userId,
        email: session.user.email,
        fullName: session.user.fullName ?? '',
        roleName: session.user.roleName,
        tenantId: session.user.tenantId ?? null,
        branchIds: session.user.branchIds,
        activeBranchId: session.user.activeBranchId ?? null,
        mfaVerified: true,
      },
    };
  }

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(cognitoDirectLoginSchema))
    dto: CognitoDirectLoginDTO,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const target = this.requireDirectTarget(req);
    const result = await this.access!.directLogin({
      app: target.app,
      email: dto.email,
      password: dto.password,
    });
    return this.finalizeResult(result, target, req, res);
  }

  @Post('respond')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @HttpCode(200)
  async respond(
    @Body(new ZodValidationPipe(cognitoDirectRespondSchema))
    dto: CognitoDirectRespondDTO,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const target = this.requireDirectTarget(req);
    const result = await this.access!.directRespond({
      app: target.app,
      challengeToken: dto.challengeToken,
      ...(dto.newPassword ? { newPassword: dto.newPassword } : {}),
      ...(dto.code ? { code: dto.code } : {}),
    });
    return this.finalizeResult(result, target, req, res);
  }

  @Post('forgot-password')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @HttpCode(200)
  forgotPassword(
    @Body(new ZodValidationPipe(cognitoDirectForgotPasswordSchema))
    dto: CognitoDirectForgotPasswordDTO,
    @Req() req: Request,
  ) {
    const target = this.requireDirectTarget(req);
    return this.access!.directForgotPassword({
      app: target.app,
      email: dto.email,
    });
  }

  @Post('confirm-forgot-password')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  @HttpCode(200)
  confirmForgotPassword(
    @Body(new ZodValidationPipe(cognitoDirectConfirmForgotPasswordSchema))
    dto: CognitoDirectConfirmForgotPasswordDTO,
    @Req() req: Request,
  ) {
    const target = this.requireDirectTarget(req);
    return this.access!.directConfirmForgotPassword({
      app: target.app,
      email: dto.email,
      code: dto.code,
      newPassword: dto.newPassword,
    });
  }
}
