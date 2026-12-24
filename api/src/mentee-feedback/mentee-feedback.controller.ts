import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateMenteeFeedbackDto } from './mentee-feedback.dto';
import { MenteeFeedbackService } from './mentee-feedback.service';

@Controller('mentee-feedback')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('COUNSELLOR')
export class MenteeFeedbackController {
  constructor(private readonly feedback: MenteeFeedbackService) {}
  /** Completed sessions still waiting for this mentor's feedback. */
  @Get('pending') pending(@CurrentUser() user: AuthenticatedUser) { return this.feedback.pending(user); }
  @Get('mine') mine(@CurrentUser() user: AuthenticatedUser) { return this.feedback.mine(user); }
  @Post() create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateMenteeFeedbackDto) { return this.feedback.create(user, dto); }
}
