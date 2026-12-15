import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AuthenticatedUser } from '../interfaces/request.interface';

@Injectable()
export class JwtAuthGuard extends AuthGuard('cognito-session') {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const activated = (await super.canActivate(context)) as boolean;
    if (!activated) return false;
    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser;
    return Boolean(user?.userId);
  }

  handleRequest<T = AuthenticatedUser>(err: Error | null, user: T | false): T {
    if (err || !user) {
      throw err || new UnauthorizedException();
    }
    return user;
  }
}
