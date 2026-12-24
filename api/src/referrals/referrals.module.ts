import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ReferralLinkController, ReferralsController } from './referrals.controller';

// ReferralsService comes from AuthModule, which sign-up already needs it for.
@Module({ imports: [AuthModule], controllers: [ReferralsController, ReferralLinkController] })
export class ReferralsModule {}
