import { ExecutionContext, Injectable } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';

/**
 * Lets a request through with or without a valid sign-in. With one, `request.user` is set exactly as JwtAuthGuard
 * sets it; without one (or with an expired token) the request carries on anonymously. Used by public lists that
 * show signed-in people a little more (their own LGA's content).
 */
@Injectable()
export class OptionalJwtGuard extends JwtAuthGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      return await super.canActivate(context);
    } catch {
      return true;
    }
  }
}
