import { Controller, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/interfaces/request.interface';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AuthService } from './auth.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @UseGuards(JwtAuthGuard)
  @Post('me')
  @ApiOperation({
    summary:
      'Get live profile, role, tenant, and permissions for current session',
  })
  async getMe(@Req() req: AuthenticatedRequest) {
    return this.authService.getMe(req.user);
  }
}
