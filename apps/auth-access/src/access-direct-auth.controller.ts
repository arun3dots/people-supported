import {
  Body,
  Controller,
  Header,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import {
  accessDirectConfirmForgotPasswordSchema,
  accessDirectForgotPasswordSchema,
  accessDirectLoginSchema,
  accessDirectRespondSchema,
  type AccessDirectConfirmForgotPassword,
  type AccessDirectForgotPassword,
  type AccessDirectLogin,
  type AccessDirectRespond,
} from "@repo/schema";
import { AccessDirectAuthService } from "./access-direct-auth.service";
import { AccessServiceAuthGuard } from "./access-service-auth.guard";
import { ZodValidationPipe } from "./zod-validation.pipe";

@Controller("internal/access/:product/direct")
@UseGuards(AccessServiceAuthGuard)
export class AccessDirectAuthController {
  constructor(private readonly direct: AccessDirectAuthService) {}

  @Post("login")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  login(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessDirectLoginSchema))
    input: AccessDirectLogin,
  ) {
    return this.direct.login(product, input);
  }

  @Post("respond")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  respond(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessDirectRespondSchema))
    input: AccessDirectRespond,
  ) {
    return this.direct.respond(product, input);
  }

  @Post("forgot-password")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  forgotPassword(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessDirectForgotPasswordSchema))
    input: AccessDirectForgotPassword,
  ) {
    return this.direct.forgotPassword(product, input);
  }

  @Post("confirm-forgot-password")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  confirmForgotPassword(
    @Param("product") product: string,
    @Body(new ZodValidationPipe(accessDirectConfirmForgotPasswordSchema))
    input: AccessDirectConfirmForgotPassword,
  ) {
    return this.direct.confirmForgotPassword(product, input);
  }
}
