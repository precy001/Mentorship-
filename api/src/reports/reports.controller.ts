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
  /** ?days=7|30|90|365 (default 30) · ?followUp=true to list only feedback marked for follow-up. */
  @Get() summary(@Query('days') days?: string, @Query('followUp') followUp?: string) {
    return this.reports.summary(Number(days) || 30, followUp === 'true');
  }
}
