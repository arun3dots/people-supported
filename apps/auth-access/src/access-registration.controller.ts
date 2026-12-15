import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  accessInvitationAcceptSchema,
  accessInvitationCreateSchema,
  accessInvitationListSchema,
  accessInvitationRevokeSchema,
  accessProductSyncSchema,
  accessTenantBootstrapAdminSchema,
  accessTenantEnrollSchema,
  accessTenantStatusSchema,
  z,
  type AccessInvitationAccept,
  type AccessInvitationCreate,
  type AccessInvitationList,
  type AccessInvitationRevoke,
  type AccessProductSync,
  type AccessTenantBootstrapAdmin,
  type AccessTenantEnroll,
  type AccessTenantStatus,
} from "@repo/schema";
import { AccessInvitationsService } from "./access-invitations";
import { AccessServiceAuthGuard } from "./access-service-auth.guard";
import { AccessStore } from "./access-store";
import { ZodValidationPipe } from "./zod-validation.pipe";

@Controller("internal/access/:product")
@UseGuards(AccessServiceAuthGuard)
export class AccessRegistrationController {
  constructor(
    private readonly access: AccessStore,
    private readonly invitations: AccessInvitationsService,
  ) {}

  @Post("product/sync")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  syncProduct(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessProductSyncSchema))
    input: AccessProductSync,
  ) {
    return this.access.syncProduct(product, input);
  }

  @Get("tenants")
  @Header("Cache-Control", "no-store")
  listTenants(@Param("product") product: string) {
    return this.access.listTenants(product);
  }

  @Post("tenants/enroll")
  @Header("Cache-Control", "no-store")
  @HttpCode(201)
  enrollTenant(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessTenantEnrollSchema))
    input: AccessTenantEnroll,
  ) {
    return this.access.enrollTenant(product, input);
  }

  @Post("tenants/:tenantId/bootstrap-admin")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  bootstrapTenantAdmin(
    @Param("product") product: string,
    @Param("tenantId", new ZodValidationPipe(z.string().uuid()))
    tenantId: string,
    @Body(new ZodValidationPipe(accessTenantBootstrapAdminSchema))
    input: AccessTenantBootstrapAdmin,
  ) {
    return this.access.bootstrapTenantAdmin(product, tenantId, input);
  }

  @Post("tenants/:tenantId/status")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  setTenantStatus(
    @Param("product") product: string,
    @Param("tenantId", new ZodValidationPipe(z.string().uuid()))
    tenantId: string,
    @Body(new ZodValidationPipe(accessTenantStatusSchema))
    input: AccessTenantStatus,
  ) {
    return this.access.setTenantStatus(product, tenantId, input.enabled);
  }

  @Post("invitations")
  @Header("Cache-Control", "no-store")
  @HttpCode(201)
  createInvitation(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessInvitationCreateSchema))
    input: AccessInvitationCreate,
  ) {
    return this.invitations.createInvitation(product, input);
  }

  @Post("invitations/list")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  listInvitations(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessInvitationListSchema))
    input: AccessInvitationList,
  ) {
    return this.invitations.listInvitations(product, input.actor);
  }

  @Post("invitations/:id/revoke")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  revokeInvitation(
    @Param("product") product: string,
    @Param("id", new ZodValidationPipe(z.string().uuid())) id: string,
    @Body(new ZodValidationPipe(accessInvitationRevokeSchema))
    input: AccessInvitationRevoke,
  ) {
    return this.invitations.revokeInvitation(product, id, input.actor);
  }

  @Post("invitations/accept")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  acceptInvitation(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessInvitationAcceptSchema))
    input: AccessInvitationAccept,
  ) {
    return this.invitations.acceptInvitation(product, input);
  }
}
