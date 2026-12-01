import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  AuthUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { AdminOnly } from '../guards/admin-only.decorator';
import {
  AdminCreditGrantCreateDto,
  AdminCreditGrantVenuesQueryDto,
  AdminCreditGrantsQueryDto,
} from './admin-credit-grants.dto';
import { AdminCreditGrantsService } from './admin-credit-grants.service';

@Controller('admin/credit-grants')
@AdminOnly()
export class AdminCreditGrantsController {
  constructor(private readonly grants: AdminCreditGrantsService) {}

  @Get('venues')
  searchVenues(@Query() query: AdminCreditGrantVenuesQueryDto) {
    return this.grants.searchVenues(query);
  }

  @Get('venues/:venueId')
  venueWallet(@Param('venueId') venueId: string) {
    return this.grants.venueWallet(venueId);
  }

  @Get()
  list(@Query() query: AdminCreditGrantsQueryDto) {
    return this.grants.list(query);
  }

  @Post()
  grant(
    @CurrentUser() user: AuthUser,
    @Body() dto: AdminCreditGrantCreateDto,
  ) {
    return this.grants.grant(user.userId, dto);
  }
}