import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export const listingReportReasons = [
  'misleading',
  'prohibited_goods',
  'counterfeit',
  'incorrect_category',
  'duplicate',
  'inappropriate',
  'other',
] as const;

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateListingReportDto {
  @IsIn(listingReportReasons)
  reasonCode!: typeof listingReportReasons[number];

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(1_000)
  details?: string;
}

export class ReportReviewNoteDto {
  @Transform(trimString)
  @IsString()
  @MinLength(5)
  @MaxLength(1_000)
  reviewerNote!: string;
}
