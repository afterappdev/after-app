import { Body, Controller, Param, Post } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  AuthUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { BannersService } from '../../banners/banners.service';
import type { VipPushTimingChoice } from '../../promo-push/vip-push-timing';
import { AdminOnly } from '../guards/admin-only.decorator';

class AdminVipPublicationDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @IsIn(['IMMEDIATE', 'SLOT_11', 'SLOT_17'])
  pushTiming!: VipPushTimingChoice;
}

class AdminCreatePublicationDto {
  @IsOptional()
  @IsUrl({ require_tld: false })
  imageUrl?: string;

  @IsString()
  @MaxLength(20)
  title!: string;

  @IsString()
  @MaxLength(60)
  description!: string;

  @IsIn(['COMMON', 'VIP'])
  tier!: 'COMMON' | 'VIP';

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  dates!: string[];

  @IsBoolean()
  pushEnabled!: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdminVipPublicationDto)
  vipPublications?: AdminVipPublicationDto[];

  @IsIn(['VENUE', 'COURTESY'])
  creditMode!: 'VENUE' | 'COURTESY';

  @IsString()
  idempotencyKey!: string;
}

@Controller('admin/venues/:venueId/publications')
@AdminOnly()
export class AdminVenuePublicationsController {
  constructor(private readonly banners: BannersService) {}

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Param('venueId') venueId: string,
    @Body() dto: AdminCreatePublicationDto,
  ) {
    return this.banners.createForAdmin(user.userId, venueId, dto);
  }
}
