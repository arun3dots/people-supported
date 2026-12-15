import {
  Body,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Header,
  Injectable,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  switchBranchSchema,
  type SwitchBranchDTO,
  switchOrganizationSchema,
  type SwitchOrganizationDTO,
  type UserOrganizationsResponseDTO,
} from '@repo/schema';
import type { Request, Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { ZodValidationPipe } from '../common/pipes/zod.pipe';
import {
  ACCESS_COOKIE_OPTIONS,
  clearAuthCookies,
  clearStaleDomainCookies,
  extractCookieValues,
  isSecureCookieRequest,
} from './auth-cookie.util';
import {
  CognitoConfig,
  isLoopbackHost,
  resolveAppForRequest,
} from './cognito/cognito-config';
import { cognitoRequestSession } from './cognito/cognito-jwt.strategy';
import {
  CognitoSessions,
  isCognitoRefresh,
} from './cognito/cognito-sessions.service';
import { setCognitoCookies } from './cognito/cognito.controller';

function extractCognitoRefreshCookie(req: Request): string | undefined {
  const all = extractCookieValues(req, 'refresh_token');
  for (let i = all.length - 1; i >= 0; i--) {
    if (isCognitoRefresh(all[i])) return all[i];
  }
  return undefined;
}

@Injectable()
export class SessionLogoutGuard extends JwtAuthGuard {
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    return (
      Boolean(extractCognitoRefreshCookie(req)) || super.canActivate(context)
    );
  }
}

@ApiTags('Auth')
@Controller('auth')
export class AuthSessionController {
  constructor(
    private readonly audit: AuditService,
    private readonly config: CognitoConfig,
    private readonly cognito: CognitoSessions,
  ) {}

  private checkOrigin(req: Request) {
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

  @Post('refresh')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Refresh the active application session' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cognito = extractCognitoRefreshCookie(req);
    if (!cognito) {
      throw new UnauthorizedException('No refresh token provided');
    }
    const target = this.checkOrigin(req);
    const secure = isSecureCookieRequest(req, target.secure);
    setCognitoCookies(
      res,
      secure,
      await this.cognito.refresh(cognito, target),
      req,
    );
    return { success: true };
  }

  @UseGuards(SessionLogoutGuard)
  @Post('logout')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Sign out the active application session' })
  async logout(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cognito = extractCognitoRefreshCookie(req);
    if (!cognito) {
      throw new UnauthorizedException('No session credential provided.');
    }
    const target = this.checkOrigin(req);
    const secure = isSecureCookieRequest(req, target.secure);
    try {
      const { userId, tenantId, signOutUrl } = await this.cognito.logout(
        cognito,
        target,
      );
      if (tenantId) {
        await this.audit
          .emitAuth({
            actionType: 'LOGOUT',
            userId,
            tenantId,
            entityType: 'User',
            entityId: userId,
            metadata: { provider: 'cognito', app: target.app },
          })
          .catch(() => {});
      }
      return { success: true, signOutUrl };
    } finally {
      clearAuthCookies(res, req, secure);
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('switch-branch')
  async switchBranch(
    @Body(new ZodValidationPipe(switchBranchSchema)) dto: SwitchBranchDTO,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = cognitoRequestSession(req);
    if (!session) {
      throw new UnauthorizedException('Cognito session is unavailable.');
    }
    const target = this.checkOrigin(req);
    const secure = isSecureCookieRequest(req, target.secure);
    const result = await this.cognito.switchBranch(
      session,
      req.user.userId,
      dto.branchId,
      target.app,
    );
    clearStaleDomainCookies(res, req, secure);
    res.cookie(
      'access_token',
      result.accessToken,
      ACCESS_COOKIE_OPTIONS(secure),
    );
    return { success: true, activeBranchId: result.activeBranchId };
  }

  @UseGuards(JwtAuthGuard)
  @Get('organizations')
  @Header('Cache-Control', 'no-store')
  async organizations(
    @Req() req: AuthenticatedRequest,
  ): Promise<UserOrganizationsResponseDTO> {
    const session = cognitoRequestSession(req);
    if (!session) {
      throw new UnauthorizedException('Cognito session is unavailable.');
    }
    const expectedApp =
      req.user.roleName === 'SuperAdmin' && !req.user.tenantId
        ? 'superadmin'
        : 'web';
    return this.cognito.listOrganizations(
      session,
      req.user.userId,
      expectedApp,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post('switch-organization')
  @Header('Cache-Control', 'no-store')
  async switchOrganization(
    @Body(new ZodValidationPipe(switchOrganizationSchema))
    dto: SwitchOrganizationDTO,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = cognitoRequestSession(req);
    if (!session) {
      throw new UnauthorizedException('Cognito session is unavailable.');
    }
    const target = this.checkOrigin(req);
    const secure = isSecureCookieRequest(req, target.secure);
    const result = await this.cognito.switchOrganization(
      session,
      req.user.userId,
      dto.tenantId,
      target.app,
    );
    clearStaleDomainCookies(res, req, secure);
    res.cookie(
      'access_token',
      result.accessToken,
      ACCESS_COOKIE_OPTIONS(secure),
    );
    return {
      success: true,
      tenantId: result.tenantId,
      activeBranchId: result.activeBranchId,
    };
  }
}
