import { Transform, Type } from 'class-transformer';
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
} from 'class-validator';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CatalogCategoriesQueryDto {
  @IsOptional()
  @IsIn(['fr', 'en'])
  language?: 'fr' | 'en';

  @IsOptional()
  @IsIn(['product', 'service'])
  type?: 'product' | 'service';
}

export class CatalogListingsQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  category?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(100)
  seller?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' ? true : value === 'false' ? false : value)
  @IsBoolean()
  availableOnly?: boolean;

  @IsOptional()
  @IsIn(['product', 'service'])
  type?: 'product' | 'service';

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  location?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.toUpperCase() : value)
  @IsIn(['CDF', 'USD'])
  currency?: 'CDF' | 'USD';

  @IsOptional()
  @Transform(trimString)
  @Matches(/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/)
  @MaxLength(24)
  minPrice?: string;

  @IsOptional()
  @Transform(trimString)
  @Matches(/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/)
  @MaxLength(24)
  maxPrice?: string;

  @IsOptional()
  @IsIn(['recent', 'price_asc', 'price_desc'])
  sort?: 'recent' | 'price_asc' | 'price_desc';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(48)
  limit?: number;

  @IsOptional()
  @IsIn(['fr', 'en'])
  language?: 'fr' | 'en';
}

export class CatalogListingDetailQueryDto {
  @IsOptional()
  @IsIn(['fr', 'en'])
  language?: 'fr' | 'en';
}
