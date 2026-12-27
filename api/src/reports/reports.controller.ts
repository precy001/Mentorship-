import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ReportsService } from './reports.service';

/** Reports are read by both Admin and Super Admin. */
@Controller('reports')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN', 'SUPER_ADMIN')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}
  /** ?days=7|30|90|365 (default 30) · ?followUp=true for follow-ups only · Super Admin: ?state=…&lga=… for one LGA. */
  @Get() summary(@CurrentUser() actor: AuthenticatedUser, @Query('days') days?: string, @Query('followUp') followUp?: string, @Query('state') state?: string, @Query('lga') lga?: string) {
    return this.reports.summary(actor, Number(days) || 30, followUp === 'true', { state, lga });
  }
}
