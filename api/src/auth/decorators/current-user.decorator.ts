import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: 'MEMBER' | 'COUNSELLOR' | 'ADMIN' | 'SUPER_ADMIN';
  status: string;
  /** The LGA an Admin manages (null for everyone else, including the Super Admin, who manages every LGA). */
  adminState?: string | null;
  adminLga?: string | null;
}

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user,
);
