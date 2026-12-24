import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MenteeFeedbackController } from './mentee-feedback.controller';
import { MenteeFeedbackService } from './mentee-feedback.service';

@Module({ imports: [AuthModule], controllers: [MenteeFeedbackController], providers: [MenteeFeedbackService] })
export class MenteeFeedbackModule {}
