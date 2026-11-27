import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

const trimMessage = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class SendMessageDto {
  @Transform(trimMessage)
  @IsString()
  @MinLength(1)
  @MaxLength(4_000)
  body!: string;
}

export class CreateListingInquiryDto {
  @Transform(trimMessage)
  @IsString()
  @MinLength(5)
  @MaxLength(4_000)
  body!: string;
}
