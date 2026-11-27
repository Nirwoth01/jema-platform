import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class AddressDto {
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  label?: string;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  recipientName?: string;

  @Transform(trimString)
  @IsOptional()
  @Matches(/^\+[1-9]\d{1,14}$/)
  @MaxLength(20)
  phoneE164?: string;

  @IsOptional()
  @IsUUID()
  locationId?: string | null;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(240)
  addressLine?: string;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  additionalDetails?: string | null;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
