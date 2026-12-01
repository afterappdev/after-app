import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtStrategy } from '../../auth/jwt.strategy';
import { PrismaService } from '../../prisma/prisma.service';
import { RolesGuard } from '../guards/roles.guard';
import { AdminCreditGrantsController } from './admin-credit-grants.controller';
import { AdminCreditGrantsService } from './admin-credit-grants.service';

describe('Admin credit grants HTTP', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;
  const grants = {
    list: jest.fn(),
    grant: jest.fn(),
    searchVenues: jest.fn(),
    venueWallet: jest.fn(),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: 'test-secret' }),
      ],
      controllers: [AdminCreditGrantsController],
      providers: [
        { provide: AdminCreditGrantsService, useValue: grants },
        JwtStrategy,
        RolesGuard,
        {
          provide: PrismaService,
          useValue: { user: { findUnique: jest.fn(async () => ({ id: 'u' })) } },
        },
        {
          provide: ConfigService,
          useValue: { getOrThrow: () => 'test-secret' },
        },
      ],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    jwt = module.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    grants.list.mockReset();
    grants.list.mockResolvedValue({
      items: [],
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
      totals: { commonCredits: 0, vipCredits: 0 },
    });
    grants.grant.mockReset();
    grants.searchVenues.mockReset();
    grants.venueWallet.mockReset();
  });

  function token(role: Role) {
    return jwt.sign({ sub: `id-${role}`, email: `${role}@after.local`, role });
  }

  it('sem token → 401', async () => {
    await request(app.getHttpServer()).get('/admin/credit-grants').expect(401);
    expect(grants.list).not.toHaveBeenCalled();
  });

  it.each([Role.USER, Role.VENUE])('%s não concede crédito', async (role) => {
    await request(app.getHttpServer())
      .post('/admin/credit-grants')
      .set('Authorization', `Bearer ${token(role)}`)
      .send({
        venueId: 'v1',
        commonCredits: 1,
        vipCredits: 0,
        reason: 'teste interno',
        idempotencyKey: 'key-12345678',
      })
      .expect(403);
    expect(grants.grant).not.toHaveBeenCalled();
  });

  it('ADMIN lista concessões', async () => {
    await request(app.getHttpServer())
      .get('/admin/credit-grants')
      .set('Authorization', `Bearer ${token(Role.ADMIN)}`)
      .expect(200);
    expect(grants.list).toHaveBeenCalled();
  });

  it('ADMIN concede créditos', async () => {
    grants.grant.mockResolvedValue({ id: 'g1', replayed: false });
    await request(app.getHttpServer())
      .post('/admin/credit-grants')
      .set('Authorization', `Bearer ${token(Role.ADMIN)}`)
      .send({
        venueId: 'v1',
        commonCredits: 1,
        vipCredits: 0,
        reason: 'ajuste de suporte',
        idempotencyKey: 'idem-abcdefgh',
      })
      .expect(201);
    expect(grants.grant).toHaveBeenCalled();
  });
});