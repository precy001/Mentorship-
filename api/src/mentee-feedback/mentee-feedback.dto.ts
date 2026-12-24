import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Trim } from '../common/transformers';

export const PROGRESS_VALUES = ['GOOD_PROGRESS', 'SOME_PROGRESS', 'NEEDS_SUPPORT'] as const;
export type Progress = (typeof PROGRESS_VALUES)[number];

export class CreateMenteeFeedbackDto {
  @IsOptional() @IsString() appointmentId?: string;
  @IsOptional() @IsString() discussionId?: string;
  @IsInt({ message: 'Choose how engaged the mentee was.' }) @Min(1, { message: 'Choose how engaged the mentee was.' }) @Max(5, { message: 'Choose how engaged the mentee was.' }) engagement!: number;
  @IsIn(PROGRESS_VALUES, { message: 'Choose how the mentee is progressing.' }) progress!: Progress;
  @Trim() @IsString() @MinLength(10, { message: 'Write at least a sentence about the session (10 characters or more).' }) @MaxLength(2000, { message: 'Keep the notes to 2,000 characters or fewer.' }) notes!: string;
  @IsOptional() @IsBoolean() followUp?: boolean;
}
