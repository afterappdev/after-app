import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const ADMIN_CREDIT_GRANT_MAX_PER_KIND = 100;

export class AdminCreditGrantCreateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  venueId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(ADMIN_CREDIT_GRANT_MAX_PER_KIND)
  commonCredits!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(ADMIN_CREDIT_GRANT_MAX_PER_KIND)
  vipCredits!: number;

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(120)
  idempotencyKey!: string;
}

export class AdminCreditGrantsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  venueId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  from?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  to?: string;

  @IsOptional()
  @IsIn(['COMMON', 'VIP', 'ANY'])
  creditKind?: 'COMMON' | 'VIP' | 'ANY';
}

export class AdminCreditGrantVenuesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  state?: string;
}