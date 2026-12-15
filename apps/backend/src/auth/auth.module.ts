import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { AuditModule } from '../audit/audit.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import {
  AuthSessionController,
  SessionLogoutGuard,
} from './auth-session.controller';
import { CognitoModule } from './cognito/cognito.module';

@Module({
  imports: [AuditModule, PassportModule, CognitoModule],
  controllers: [AuthController, AuthSessionController],
  providers: [AuthService, SessionLogoutGuard],
  exports: [AuthService],
})
export class AuthModule {}
