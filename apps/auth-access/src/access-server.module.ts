import {
  Body,
  Controller,
  Header,
  HttpCode,
  Module,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  accessActorSchema,
  accessCreateCommandSchema,
  accessDirectoryEnsureSchema,
  accessDirectoryOperateSchema,
  accessMemberCommandSchema,
  accessOAuthExchangeSchema,
  accessOAuthRefreshSchema,
  accessOAuthRevokeSchema,
  accessOAuthStartSchema,
  accessSlugSchema,
  accessUpdateCommandSchema,
  completeAccessStaffSchema,
  reserveAccessStaffSchema,
  z,
  type AccessActor,
  type AccessCreateCommand,
  type AccessDirectoryEnsure,
  type AccessDirectoryOperate,
  type AccessMemberCommand,
  type AccessOAuthExchange,
  type AccessOAuthRefresh,
  type AccessOAuthRevoke,
  type AccessOAuthStart,
  type AccessUpdateCommand,
  type CompleteAccessStaff,
  type ReserveAccessStaff,
} from "@repo/schema";
import { ZodValidationPipe } from "./zod-validation.pipe";
import { AccessCognitoDirectory } from "./access-cognito-directory";
import { AccessDirectAuthController } from "./access-direct-auth.controller";
import { AccessDirectAuthService } from "./access-direct-auth.service";
import { AccessInvitationsService } from "./access-invitations";
import { AccessOAuthService } from "./access-oauth.service";
import { AccessRegistrationController } from "./access-registration.controller";
import { AccessServiceAuthGuard } from "./access-service-auth.guard";
import { AccessStore } from "./access-store";

@Controller("internal/access/:product")
@UseGuards(AccessServiceAuthGuard)
class AccessServerController {
  constructor(
    private readonly access: AccessStore,
    private readonly directory: AccessCognitoDirectory,
    private readonly oauth: AccessOAuthService,
  ) {}

  @Post("staff/reserve")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  reserveStaff(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(reserveAccessStaffSchema))
    input: ReserveAccessStaff,
  ) {
    return this.access.reserveStaff(product, input);
  }

  @Post("staff/complete")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  completeStaff(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(completeAccessStaffSchema))
    input: CompleteAccessStaff,
  ) {
    return this.access.completeStaff(product, input);
  }

  @Post("check")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  check(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessActorSchema)) actor: AccessActor,
  ) {
    return this.access.check(product, actor);
  }

  @Post("console")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  console(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessActorSchema)) actor: AccessActor,
  ) {
    return this.access.console(product, actor);
  }

  @Post("roles")
  @Header("Cache-Control", "no-store")
  createRole(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessCreateCommandSchema))
    command: AccessCreateCommand,
  ) {
    return this.access.createRole(product, command.actor, command.role);
  }

  @Post("roles/:key")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  updateRole(
    @Param("product") product: string,
    @Param("key", new ZodValidationPipe(accessSlugSchema)) key: string,
    @Body(new ZodValidationPipe(accessUpdateCommandSchema))
    command: AccessUpdateCommand,
  ) {
    return this.access.updateRole(product, command.actor, key, command.role);
  }

  @Post("members/:id")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  updateMember(
    @Param("product") product: string,
    @Param("id", new ZodValidationPipe(z.string().uuid())) id: string,
    @Body(new ZodValidationPipe(accessMemberCommandSchema))
    command: AccessMemberCommand,
  ) {
    return this.access.updateMembership(
      product,
      command.actor,
      id,
      command.membership,
    );
  }

  @Post("directory/ensure")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  async ensureDirectoryIdentity(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessDirectoryEnsureSchema))
    input: AccessDirectoryEnsure,
  ) {
    await this.access.assertEnabledTenant(product, input.tenantId);
    return this.directory.ensureIdentity(product, input);
  }

  @Post("directory/operate")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  async operateDirectory(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessDirectoryOperateSchema))
    input: AccessDirectoryOperate,
  ) {
    await this.access.assertEnabledTenant(product, input.tenantId);
    if (
      input.operation === "disable" &&
      (await this.access.hasOtherEnabledMemberships(
        product,
        input.tenantId,
        input.subject,
      ))
    ) {
      return { ok: true, globalDisableSkipped: true };
    }
    return this.directory.operate(input);
  }

  @Post("oauth/start")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  startOAuth(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessOAuthStartSchema)) input: AccessOAuthStart,
  ) {
    return this.oauth.start(product, input);
  }

  @Post("oauth/exchange")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  exchangeOAuth(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessOAuthExchangeSchema))
    input: AccessOAuthExchange,
  ) {
    return this.oauth.exchange(product, input);
  }

  @Post("oauth/refresh")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  refreshOAuth(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessOAuthRefreshSchema))
    input: AccessOAuthRefresh,
  ) {
    return this.oauth.refresh(product, input);
  }

  @Post("oauth/revoke")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  revokeOAuth(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessOAuthRevokeSchema))
    input: AccessOAuthRevoke,
  ) {
    return this.oauth.revoke(product, input);
  }
}

@Module({
  controllers: [
    AccessServerController,
    AccessRegistrationController,
    AccessDirectAuthController,
  ],
  providers: [
    AccessStore,
    AccessCognitoDirectory,
    AccessInvitationsService,
    AccessDirectAuthService,
    AccessOAuthService,
    AccessServiceAuthGuard,
  ],
})
export class AccessServerModule {}
