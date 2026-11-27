import { Controller, Get, Query } from '@nestjs/common';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { geocodeVenueProfileAssessed } from '../../common/utils/geo';
import { AdminOnly } from '../guards/admin-only.decorator';

class AdminGeocodeQueryDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  address!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  state?: string;
}

@Controller('admin/venues')
@AdminOnly()
export class AdminVenueGeocodeController {
  @Get('geocode')
  async geocode(@Query() query: AdminGeocodeQueryDto) {
    const address = query.address?.trim() ?? '';
    if (address.length < 2) {
      return {
        status: 'failed',
        precision: 'failed',
        point: null,
        detail: 'Informe o endereço.',
      };
    }
    const assessed = await geocodeVenueProfileAssessed({
      address,
      city: query.city,
      state: query.state,
    });
    return {
      status: assessed.status,
      precision: assessed.precision,
      lat: assessed.point?.lat ?? null,
      lng: assessed.point?.lng ?? null,
      detail: assessed.detail ?? null,
    };
  }
}