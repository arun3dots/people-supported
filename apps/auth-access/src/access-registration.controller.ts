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
  accessProductSyncSchema,
  accessTenantBootstrapAdminSchema,
  accessTenantEnrollSchema,
  accessTenantStatusSchema,
  z,
  type AccessProductSync,
  type AccessTenantBootstrapAdmin,
  type AccessTenantEnroll,
  type AccessTenantStatus,
} from "@repo/schema";
import { AccessServiceAuthGuard } from "./access-service-auth.guard";
import { AccessStore } from "./access-store";
import { ZodValidationPipe } from "./zod-validation.pipe";

@Controller("internal/access/:product")
@UseGuards(AccessServiceAuthGuard)
export class AccessRegistrationController {
  constructor(private readonly access: AccessStore) {}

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
}
