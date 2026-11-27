import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateSellerProfileDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  displayName!: string;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(700)
  description?: string;

  @IsOptional()
  @IsIn(['CDF', 'USD'])
  defaultCurrencyCode?: 'CDF' | 'USD';
}

export class UpdateSellerProfileDto {
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  displayName?: string;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(700)
  description?: string;

  @IsOptional()
  @IsIn(['CDF', 'USD'])
  defaultCurrencyCode?: 'CDF' | 'USD';
}

export class CreateSellerListingDto {
  @Transform(trimString)
  @IsString()
  @MinLength(4)
  @MaxLength(120)
  title!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(20)
  @MaxLength(4_000)
  description!: string;

  @Transform(trimString)
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(80)
  categorySlug!: string;

  @IsIn(['product', 'service'])
  listingType!: 'product' | 'service';

  @Transform(trimString)
  @IsString()
  @Matches(/^(?:0|[1-9]\d{0,14})(?:\.\d{1,4})?$/)
  price!: string;

  @IsIn(['CDF', 'USD'])
  currencyCode!: 'CDF' | 'USD';

  @IsOptional()
  @IsBoolean()
  priceNegotiable?: boolean;

  @IsOptional()
  @IsIn(['new', 'used', 'refurbished'])
  conditionCode?: 'new' | 'used' | 'refurbished';

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(1_440)
  serviceDurationMinutes?: number;

  @IsOptional()
  @IsBoolean()
  submitForReview?: boolean;
}

export class UpdateSellerListingDto {
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MinLength(4)
  @MaxLength(120)
  title?: string;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MinLength(20)
  @MaxLength(4_000)
  description?: string;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(80)
  categorySlug?: string;

  @IsOptional()
  @IsIn(['product', 'service'])
  listingType?: 'product' | 'service';

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @Matches(/^(?:0|[1-9]\d{0,14})(?:\.\d{1,4})?$/)
  price?: string;

  @IsOptional()
  @IsIn(['CDF', 'USD'])
  currencyCode?: 'CDF' | 'USD';

  @IsOptional()
  @IsBoolean()
  priceNegotiable?: boolean;

  @IsOptional()
  @IsIn(['new', 'used', 'refurbished'])
  conditionCode?: 'new' | 'used' | 'refurbished' | null;

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(1_440)
  serviceDurationMinutes?: number | null;
}

export class ModerationDecisionDto {
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(1_000)
  reviewerNote?: string;
}

export class UpdateSellerStockDto {
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  quantity!: number;
}

export class CreateSellerVariantDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  label!: string;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  quantity!: number;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @Matches(/^(?:0|[1-9]\d{0,14})(?:\.\d{1,4})?$/)
  priceOverride?: string | null;

  @IsOptional()
  @IsIn(['CDF', 'USD'])
  currencyCode?: 'CDF' | 'USD' | null;
}

export class UpdateSellerVariantDto {
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  label?: string;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @Matches(/^(?:0|[1-9]\d{0,14})(?:\.\d{1,4})?$/)
  priceOverride?: string | null;

  @IsOptional()
  @IsIn(['CDF', 'USD'])
  currencyCode?: 'CDF' | 'USD' | null;
}
