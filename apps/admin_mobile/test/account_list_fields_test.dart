import 'dart:typed_data';

import 'package:after_admin/core/formatters/admin_formatters.dart';
import 'package:after_admin/data/admin_account.dart';
import 'package:after_admin/data/admin_accounts_stats.dart';
import 'package:after_admin/data/admin_api.dart';
import 'package:after_admin/data/admin_city_scope.dart';
import 'package:after_admin/data/admin_coupon.dart';
import 'package:after_admin/data/admin_dashboard.dart';
import 'package:after_admin/data/admin_evento.dart';
import 'package:after_admin/data/admin_finance.dart';
import 'package:after_admin/data/admin_report.dart';
import 'package:after_admin/data/admin_sale.dart';
import 'package:after_admin/data/admin_sales_summary.dart';
import 'package:after_admin/data/admin_session.dart';
import 'package:after_admin/data/admin_venue_profile.dart';
import 'package:after_admin/data/admin_credit_grant.dart';
import 'package:after_admin/data/paginated.dart';
import 'package:after_admin/features/accounts/accounts_controller.dart';
import 'package:after_admin/features/accounts/accounts_overview.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

void main() {
  setUpAll(() async {
    await initializeDateFormatting('pt_BR');
  });

  test('AdminAccount lê foto, faixa e categoria', () {
    final account = AdminAccount.fromJson({
      'id': 'u1',
      'name': 'Ana',
      'email': 'ana@after.local',
      'role': 'USER',
      'state': 'SP',
      'city': 'Campinas',
      'avatarUrl': 'https://cdn.example/ana.jpg',
      'ageBand': 'AGE_19_35',
      'venueCategory': '🍻 Bares e Botecos',
      'venueLogoUrl': 'https://cdn.example/logo.jpg',
      'contactPhone': '41999990000',
    });
    expect(account.avatarUrl, 'https://cdn.example/ana.jpg');
    expect(account.ageBand, 'AGE_19_35');
    expect(account.venueCategory, '🍻 Bares e Botecos');
    expect(account.venueLogoUrl, 'https://cdn.example/logo.jpg');
    expect(account.contactPhone, '41999990000');
  });

  testWidgets('card de usuário mostra foto e faixa etária', (tester) async {
    final account = AdminAccount(
      id: 'u1',
      name: 'Ana',
      email: 'ana@after.local',
      role: 'USER',
      state: 'SP',
      city: 'Campinas',
      createdAt: DateTime.utc(2026, 9, 1),
      avatarUrl: 'https://cdn.example/ana.jpg',
      ageBand: 'AGE_19_35',
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AccountsMobileAccountCard(
            account: account,
            isVenue: false,
            controller: AccountsController(_IdleApi()),
          ),
        ),
      ),
    );
    expect(find.text(ageBandLabel('AGE_19_35')), findsOneWidget);
    expect(find.text('Não informado'), findsNothing);
    final image = tester.widget<Image>(find.byType(Image));
    expect((image.image as NetworkImage).url, 'https://cdn.example/ana.jpg');
  });

  testWidgets('card de estabelecimento mostra foto e categoria', (tester) async {
    final account = AdminAccount(
      id: 'u2',
      name: 'Dono',
      email: 'bar@after.local',
      role: 'VENUE',
      state: 'PR',
      city: 'Curitiba',
      createdAt: DateTime.utc(2026, 9, 2),
      venueName: 'Bar Central',
      venueCategory: '🍻 Bares e Botecos',
      venueLogoUrl: 'https://cdn.example/logo.jpg',
      contactPhone: '41999990000',
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AccountsVenueMobileCard(
            account: account,
            controller: AccountsController(_IdleApi()),
          ),
        ),
      ),
    );
    expect(find.text('🍻 Bares e Botecos'), findsOneWidget);
    expect(find.text('Não informado'), findsNothing);
    final image = tester.widget<Image>(find.byType(Image));
    expect((image.image as NetworkImage).url, 'https://cdn.example/logo.jpg');
  });

  testWidgets('lista mostra Esportes quando banco tem Lazer e Diversão', (tester) async {
    final account = AdminAccount(
      id: 'v-arena',
      name: 'Dono',
      email: 'after-standard-venues@internal',
      role: 'VENUE',
      state: 'PR',
      city: 'Curitiba',
      createdAt: DateTime.utc(2026, 11, 1),
      venueName: 'Arena Coxits Beach',
      venueCategory: '🎯 Lazer e Diversão',
    );
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AccountsVenueMobileCard(
            account: account,
            controller: AccountsController(_IdleApi()),
          ),
        ),
      ),
    );
    expect(find.text('⚽ Esportes, Lazer e Jogos'), findsOneWidget);
    expect(find.text('🎯 Lazer e Diversão'), findsNothing);
  });
}

class _IdleApi implements AdminApi {
  @override
  Future<AdminLoginResult> login({
    required String email,
    required String password,
  }) => throw UnimplementedError();

  @override
  Future<AdminMe> me() => throw UnimplementedError();

  @override
  Future<AdminDashboard> dashboard({
    String? yearMonth,
    bool refreshMetrics = false,
  }) => throw UnimplementedError();

  @override
  Future<AdminAccountsStats> accountsStats({String? city, String? state}) =>
      throw UnimplementedError();

  @override
  Future<AdminCityScopeList> accountsCities() => throw UnimplementedError();

  @override
  Future<Paginated<AdminAccount>> accounts({
    int page = 1,
    int limit = 20,
    String? role,
    String? query,
    String? city,
    String? state,
  }) => throw UnimplementedError();

  @override
  Future<AdminAccountDetail> account(String id) => throw UnimplementedError();

  @override
  Future<void> deleteAccount(String id) => throw UnimplementedError();

  @override
  Future<AdminAccountDetail> convertAccountToUser(String id) =>
      throw UnimplementedError();

  @override
  Future<AdminVenueProfile> venueProfile(String venueId) =>
      throw UnimplementedError();

  @override
  Future<AdminVenueProfile> saveVenueProfile(
    String venueId,
    Map<String, dynamic> body,
  ) => throw UnimplementedError();

  @override
  Future<AdminVenuePhoto> addVenuePhoto(
    String venueId, {
    required String url,
    required String kind,
  }) => throw UnimplementedError();

  @override
  Future<void> removeVenuePhoto(String venueId, String photoId) =>
      throw UnimplementedError();

  @override
  Future<String> uploadMedia({
    required Uint8List bytes,
    required String filename,
    String? mimeType,
  }) => throw UnimplementedError();

  @override
  Future<Paginated<AdminSale>> sales({
    int page = 1,
    int limit = 20,
    String? provider,
    String? status,
    String? from,
    String? to,
  }) => throw UnimplementedError();

  @override
  Future<AdminSaleDetail> sale(String id) => throw UnimplementedError();

  @override
  Future<AdminSalesSummary> salesSummary({
    String? yearMonth,
    String? from,
    String? to,
  }) => throw UnimplementedError();

  @override
  Future<void> registerPushToken({
    required String token,
    required String platform,
  }) => throw UnimplementedError();

  @override
  Future<void> unregisterPushToken(String token) => throw UnimplementedError();

  @override
  Future<Paginated<AdminReport>> reports({
    int page = 1,
    int limit = 20,
    String? status,
    String? targetType,
  }) => throw UnimplementedError();

  @override
  Future<AdminReportDetail> report(String id) => throw UnimplementedError();

  @override
  Future<AdminReportDetail> moderateReport(
    String id, {
    required String status,
    String? adminNote,
    bool removeContent = false,
  }) => throw UnimplementedError();

  @override
  Future<AdminReportDetail> restoreVenue(String id) =>
      throw UnimplementedError();

  @override
  Future<Paginated<AdminCoupon>> coupons({int page = 1, int limit = 20}) =>
      throw UnimplementedError();

  @override
  Future<AdminCouponDetail> coupon(String id) => throw UnimplementedError();

  @override
  Future<AdminCoupon> createCoupon({
    required String code,
    required AdminCouponKind kind,
    int? creditAmount,
    AdminCouponCreditKind creditKind = AdminCouponCreditKind.common,
    AdminPurchaseDiscountType? discountType,
    int? discountPercent,
    double? discountAmountBrl,
    bool active = true,
    String? startsAt,
    String? expiresAt,
    int? maxRedemptions,
    int maxRedemptionsPerVenue = 1,
  }) => throw UnimplementedError();

  @override
  Future<AdminCoupon> updateCoupon(
    String id, {
    bool? active,
    String? startsAt,
    String? expiresAt,
    int? maxRedemptions,
    int? maxRedemptionsPerVenue,
  }) => throw UnimplementedError();

  @override
  Future<AdminFinanceOverview> financeOverview({required String yearMonth}) =>
      throw UnimplementedError();

  @override
  Future<Paginated<AdminFinanceMovement>> financeMovements({
    required String yearMonth,
    int page = 1,
    int limit = 20,
  }) => throw UnimplementedError();

  @override
  Future<void> createFinanceEntry({
    required AdminFinanceDirection direction,
    required String description,
    required double amountBrl,
    required AdminFinanceCategory category,
    required String occurredAt,
    String? notes,
  }) => throw UnimplementedError();

  @override
  Future<List<AdminEventoSection>> eventoSections() => throw UnimplementedError();

  @override
  Future<AdminEventoSnapshot> eventoUsers({String? section}) =>
      throw UnimplementedError();

  @override
  Future<AdminEventoSnapshot> eventoFeed({
    required String since,
    String? section,
  }) =>
      throw UnimplementedError();

  @override
  Future<void> createVenuePublication({
    required String venueId,
    required String imageUrl,
    required String title,
    required String description,
    required String tier,
    required List<String> dates,
    required bool pushEnabled,
    required List<Map<String, String>> vipPublications,
    required String creditMode,
    required String idempotencyKey,
  }) => throw UnimplementedError();

  @override
  Future<void> eventoSetChecked(
    String userId, {
    required bool checked,
    String? section,
  }) =>
      throw UnimplementedError();

  @override
  Future<List<String>> listVenueCategories() => throw UnimplementedError();

  @override
  Future<List<Map<String, dynamic>>> searchLocationCities(String query) =>
      throw UnimplementedError();

  @override
  Future<List<Map<String, dynamic>>> listStandardProfiles() =>
      throw UnimplementedError();

  @override
  Future<Map<String, dynamic>> createStandardProfile(Map<String, dynamic> body) =>
      throw UnimplementedError();

  @override
  Future<Map<String, dynamic>> publishStandardProfile(String venueId) =>
      throw UnimplementedError();

  @override
  Future<Map<String, dynamic>> unpublishStandardProfile(String venueId) =>
      throw UnimplementedError();

  @override
  Future<List<Map<String, dynamic>>> listVenueClaims({String? status}) =>
      throw UnimplementedError();

  @override
  Future<void> rejectVenueClaim(String claimId) => throw UnimplementedError();

  @override
  Future<Map<String, dynamic>> approveVenueClaim(
    String claimId, {
    String? approvedEmail,
    bool sendEmail = true,
  }) =>
      throw UnimplementedError();

  @override
  Future<void> revokeVenueClaimInvite(String claimId) => throw UnimplementedError();

  @override
  Future<Paginated<AdminCreditGrantVenueOption>> searchCreditGrantVenues({
    int page = 1,
    int limit = 20,
    String? query,
    String? city,
    String? state,
  }) =>
      throw UnimplementedError();

  @override
  Future<AdminCreditGrantVenueOption> creditGrantVenueWallet(String venueId) =>
      throw UnimplementedError();

  @override
  Future<AdminCreditGrantRecord> createCreditGrant({
    required String venueId,
    required int commonCredits,
    required int vipCredits,
    required String reason,
    required String idempotencyKey,
  }) =>
      throw UnimplementedError();

  @override
  Future<AdminCreditGrantHistory> creditGrants({
    int page = 1,
    int limit = 20,
    String? venueId,
    String? from,
    String? to,
    String? creditKind,
  }) =>
      throw UnimplementedError();
}
