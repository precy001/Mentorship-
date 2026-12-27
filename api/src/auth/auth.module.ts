import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { MailModule } from '../mail/mail.module';
import { ServiceAreasModule } from '../service-areas/service-areas.module';
import { ReferralsService } from '../referrals/referrals.service';
import { VerifyEmailPageController } from './verify-email-page.controller';
import { ResetPasswordPageController } from './reset-password-page.controller';

@Module({
  imports: [
    MailModule,
    ServiceAreasModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: { expiresIn: '15m' },
      }),
    }),
  ],
  controllers: [AuthController, VerifyEmailPageController, ResetPasswordPageController],
  // ReferralsService lives here (not in ReferralsModule) because sign-up needs it and ReferralsModule needs the guards.
  providers: [AuthService, JwtAuthGuard, RolesGuard, ReferralsService],
  exports: [AuthService, JwtAuthGuard, RolesGuard, JwtModule, ReferralsService],
})
export class AuthModule {}
