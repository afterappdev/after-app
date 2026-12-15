import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import '../core/config/api_config.dart';
import '../core/network/api_client.dart';
import 'json_util.dart';
import 'admin_account.dart';
import 'admin_account_deletion.dart';
import 'admin_credit_grant.dart';
import 'admin_evento.dart';
import 'admin_venue_profile.dart';
import 'admin_accounts_stats.dart';
import 'admin_city_scope.dart';
import 'admin_coupon.dart';
import 'admin_dashboard.dart';
import 'admin_finance.dart';
import 'admin_sales_summary.dart';
import 'admin_report.dart';
import 'admin_sale.dart';
import 'admin_session.dart';
import 'paginated.dart';

abstract class AdminApi {
  Future<AdminLoginResult> login({
    required String email,
    required String password,
  });

  Future<AdminMe> me();

  Future<AdminDashboard> dashboard({String? yearMonth});

  Future<AdminAccountsStats> accountsStats({String? city, String? state});

  Future<AdminCityScopeList> accountsCities();

  Future<Paginated<AdminAccount>> accounts({
    int page = 1,
    int limit = 20,
    String? role,
    String? query,
    String? city,
    String? state,
  });

  Future<AdminAccountDetail> account(String id);

  Future<Paginated<AdminAccountDeletionEntry>> accountDeletions({
    required String status,
    int page = 1,
    int limit = 20,
    String? role,
    String? query,
  });

  Future<void> revokeVenuePublication(String venueId);

  Future<void> authorizeVenuePublication(String venueId);

  Future<void> deleteAccount(String id);

  Future<AdminAccountDetail> convertAccountToUser(String id);

  Future<Paginated<AdminSale>> sales({
    int page = 1,
    int limit = 20,
    String? provider,
    String? status,
    String? from,
    String? to,
  });

  Future<AdminSaleDetail> sale(String id);

  Future<AdminSalesSummary> salesSummary({
    String? yearMonth,
    String? from,
    String? to,
  });

  Future<void> registerPushToken({
    required String token,
    required String platform,
  });

  Future<void> unregisterPushToken(String token);

  Future<Paginated<AdminReport>> reports({
    int page = 1,
    int limit = 20,
    String? status,
    String? targetType,
  });

  Future<AdminReportDetail> report(String id);

  Future<AdminReportDetail> moderateReport(
    String id, {
    required String status,
    String? adminNote,
    bool removeContent = false,
  });

  Future<AdminReportDetail> restoreVenue(String id);

  Future<Paginated<AdminCoupon>> coupons({int page = 1, int limit = 20});

  Future<AdminCouponDetail> coupon(String id);

  Future<AdminCoupon> createCoupon({
    required String code,
    AdminCouponKind kind = AdminCouponKind.creditGrant,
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
  });

  Future<AdminCoupon> updateCoupon(
    String id, {
    bool? active,
    String? startsAt,
    String? expiresAt,
    int? maxRedemptions,
    int? maxRedemptionsPerVenue,
  });

  Future<AdminFinanceOverview> financeOverview({required String yearMonth});

  Future<Paginated<AdminFinanceMovement>> financeMovements({
    required String yearMonth,
    int page = 1,
    int limit = 8,
  });

  Future<void> createFinanceEntry({
    required AdminFinanceDirection direction,
    required String description,
    required double amountBrl,
    required AdminFinanceCategory category,
    required String occurredAt,
    String? notes,
  });

  Future<AdminVenueProfile> venueProfile(String venueId);

  Future<AdminVenueProfile> saveVenueProfile(
    String venueId,
    Map<String, dynamic> body,
  );

  Future<AdminVenuePhoto> addVenuePhoto(
    String venueId, {
    required String url,
    required String kind,
  });

  Future<void> removeVenuePhoto(String venueId, String photoId);

  Future<String> uploadMedia({
    required Uint8List bytes,
    required String filename,
    String? mimeType,
  });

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
  });

  Future<List<AdminEventoSection>> eventoSections();

  Future<AdminEventoSnapshot> eventoUsers({String? section});

  Future<AdminEventoSnapshot> eventoFeed({
    required String since,
    String? section,
  });

  Future<void> eventoSetChecked(
    String userId, {
    required bool checked,
    String? section,
  });

  Future<List<String>> listVenueCategories();

  Future<List<Map<String, dynamic>>> searchLocationCities(String query);

  Future<List<Map<String, dynamic>>> listStandardProfiles();

  Future<Map<String, dynamic>> createStandardProfile(Map<String, dynamic> body);

  Future<Map<String, dynamic>> publishStandardProfile(String venueId);

  Future<Map<String, dynamic>> unpublishStandardProfile(String venueId);

  Future<List<Map<String, dynamic>>> listVenueClaims({String? status});

  Future<void> rejectVenueClaim(String claimId);

  Future<Map<String, dynamic>> approveVenueClaim(
    String claimId, {
    String? approvedEmail,
    bool sendEmail = true,
  });

  Future<void> revokeVenueClaimInvite(String claimId);

  Future<Paginated<AdminCreditGrantVenueOption>> searchCreditGrantVenues({
    int page = 1,
    int limit = 20,
    String? query,
    String? city,
    String? state,
  });

  Future<AdminCreditGrantVenueOption> creditGrantVenueWallet(String venueId);

  Future<AdminCreditGrantRecord> createCreditGrant({
    required String venueId,
    required int commonCredits,
    required int vipCredits,
    required String reason,
    required String idempotencyKey,
  });

  Future<AdminCreditGrantHistory> creditGrants({
    int page = 1,
    int limit = 20,
    String? venueId,
    String? from,
    String? to,
    String? creditKind,
  });
}

class HttpAdminApi implements AdminApi {
  HttpAdminApi(this.client);

  final ApiClient client;

  @override
  Future<AdminLoginResult> login({
    required String email,
    required String password,
  }) async {
    final data = await client.post(
      '/admin/auth/login',
      body: {'email': email, 'password': password},
      notifyUnauthorized: false,
    );
    return AdminLoginResult.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminMe> me() async {
    final data = await client.get('/admin/me');
    return AdminMe.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminDashboard> dashboard({String? yearMonth}) async {
    final data = await client.get(
      '/admin/dashboard',
      query: {
        if (yearMonth != null && yearMonth.isNotEmpty) 'yearMonth': yearMonth,
      },
    );
    return AdminDashboard.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminAccountsStats> accountsStats({String? city, String? state}) async {
    final data = await client.get(
      '/admin/accounts/stats',
      query: {
        if (city != null && city.trim().isNotEmpty) 'city': city.trim(),
        if (state != null && state.trim().isNotEmpty) 'state': state.trim(),
      },
    );
    return AdminAccountsStats.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminCityScopeList> accountsCities() async {
    final data = await client.get('/admin/accounts/cities');
    return AdminCityScopeList.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<Paginated<AdminAccount>> accounts({
    int page = 1,
    int limit = 20,
    String? role,
    String? query,
    String? city,
    String? state,
  }) async {
    final data = await client.get(
      '/admin/accounts',
      query: {
        'page': '$page',
        'limit': '$limit',
        if (role != null && role.isNotEmpty) 'role': role,
        if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
        if (city != null && city.trim().isNotEmpty) 'city': city.trim(),
        if (state != null && state.trim().isNotEmpty) 'state': state.trim(),
      },
    );
    return Paginated.fromJson(
      Map<String, dynamic>.from(data as Map),
      AdminAccount.fromJson,
    );
  }

  @override
  Future<AdminAccountDetail> account(String id) async {
    final data = await client.get('/admin/accounts/$id');
    return AdminAccountDetail.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<Paginated<AdminAccountDeletionEntry>> accountDeletions({
    required String status,
    int page = 1,
    int limit = 20,
    String? role,
    String? query,
  }) async {
    final data = await client.get(
      '/admin/accounts/deletions',
      query: {
        'status': status,
        'page': '$page',
        'limit': '$limit',
        if (role != null && role.isNotEmpty) 'role': role,
        if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
      },
    );
    return Paginated.fromJson(
      Map<String, dynamic>.from(data as Map),
      AdminAccountDeletionEntry.fromJson,
    );
  }

  @override
  Future<void> revokeVenuePublication(String venueId) async {
    await client.post('/admin/venues/$venueId/publication/revoke');
  }

  @override
  Future<void> authorizeVenuePublication(String venueId) async {
    await client.post('/admin/venues/$venueId/publication/authorize');
  }

  @override
  Future<void> deleteAccount(String id) async {
    await client.delete('/admin/accounts/$id');
  }

  @override
  Future<AdminAccountDetail> convertAccountToUser(String id) async {
    final data = await client.post('/admin/accounts/$id/convert-to-user');
    return AdminAccountDetail.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<Paginated<AdminSale>> sales({
    int page = 1,
    int limit = 20,
    String? provider,
    String? status,
    String? from,
    String? to,
  }) async {
    final data = await client.get(
      '/admin/sales',
      query: {
        'page': '$page',
        'limit': '$limit',
        if (provider != null && provider.isNotEmpty) 'provider': provider,
        if (status != null && status.isNotEmpty && status != 'all')
          'status': status,
        if (from != null && from.isNotEmpty) 'from': from,
        if (to != null && to.isNotEmpty) 'to': to,
      },
    );
    return Paginated.fromJson(
      Map<String, dynamic>.from(data as Map),
      AdminSale.fromJson,
    );
  }

  @override
  Future<AdminSaleDetail> sale(String id) async {
    final data = await client.get('/admin/sales/$id');
    return AdminSaleDetail.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminSalesSummary> salesSummary({
    String? yearMonth,
    String? from,
    String? to,
  }) async {
    final data = await client.get(
      '/admin/sales/summary',
      query: {
        if (yearMonth != null && yearMonth.isNotEmpty) 'yearMonth': yearMonth,
        if (from != null && from.isNotEmpty) 'from': from,
        if (to != null && to.isNotEmpty) 'to': to,
      },
    );
    return AdminSalesSummary.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<void> registerPushToken({
    required String token,
    required String platform,
  }) async {
    await client.post(
      '/admin/push-tokens',
      body: {'token': token, 'platform': platform},
    );
  }

  @override
  Future<void> unregisterPushToken(String token) async {
    await client.delete(
      '/admin/push-tokens',
      body: {'token': token},
      notifyUnauthorized: false,
    );
  }

  @override
  Future<Paginated<AdminReport>> reports({
    int page = 1,
    int limit = 20,
    String? status,
    String? targetType,
  }) async {
    final data = await client.get(
      '/admin/reports',
      query: {
        'page': '$page',
        'limit': '$limit',
        if (status != null && status.isNotEmpty) 'status': status,
        if (targetType != null && targetType.isNotEmpty) 'targetType': targetType,
      },
    );
    return Paginated.fromJson(
      Map<String, dynamic>.from(data as Map),
      AdminReport.fromJson,
    );
  }

  @override
  Future<AdminReportDetail> report(String id) async {
    final data = await client.get('/admin/reports/$id');
    return AdminReportDetail.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminReportDetail> moderateReport(
    String id, {
    required String status,
    String? adminNote,
    bool removeContent = false,
  }) async {
    final data = await client.patch(
      '/admin/reports/$id',
      body: {
        'status': status,
        if (adminNote != null && adminNote.trim().isNotEmpty)
          'adminNote': adminNote.trim(),
        if (removeContent) 'removeContent': true,
      },
    );
    return AdminReportDetail.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminReportDetail> restoreVenue(String id) async {
    final data = await client.post('/admin/reports/$id/restore-venue');
    return AdminReportDetail.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<Paginated<AdminCoupon>> coupons({int page = 1, int limit = 20}) async {
    final data = await client.get(
      '/admin/coupons',
      query: {'page': '$page', 'limit': '$limit'},
    );
    return Paginated.fromJson(
      Map<String, dynamic>.from(data as Map),
      AdminCoupon.fromJson,
    );
  }

  @override
  Future<AdminCouponDetail> coupon(String id) async {
    final data = await client.get('/admin/coupons/$id');
    return AdminCouponDetail.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminCoupon> createCoupon({
    required String code,
    AdminCouponKind kind = AdminCouponKind.creditGrant,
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
  }) async {
    final start = startsAt != null && startsAt.isNotEmpty ? startsAt : null;
    final end = expiresAt != null && expiresAt.isNotEmpty ? expiresAt : null;
    final body = <String, dynamic>{
      'code': code.trim(),
      'kind': kind.apiValue,
      'active': active,
      'maxRedemptionsPerVenue': maxRedemptionsPerVenue,
      'startsAt': ?start,
      'expiresAt': ?end,
      'maxRedemptions': ?maxRedemptions,
    };
    if (kind == AdminCouponKind.creditGrant) {
      body['creditAmount'] = creditAmount;
      body['creditKind'] = creditKind.apiValue;
    } else {
      body['discountType'] = discountType?.apiValue;
      if (discountType == AdminPurchaseDiscountType.percent) {
        body['discountPercent'] = discountPercent;
      } else {
        body['discountAmountBrl'] = discountAmountBrl;
      }
    }
    final data = await client.post('/admin/coupons', body: body);
    return AdminCoupon.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminCoupon> updateCoupon(
    String id, {
    bool? active,
    String? startsAt,
    String? expiresAt,
    int? maxRedemptions,
    int? maxRedemptionsPerVenue,
  }) async {
    final data = await client.patch(
      '/admin/coupons/$id',
      body: {
        'active': ?active,
        'startsAt': ?startsAt,
        'expiresAt': ?expiresAt,
        'maxRedemptions': ?maxRedemptions,
        'maxRedemptionsPerVenue': ?maxRedemptionsPerVenue,
      },
    );
    return AdminCoupon.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminFinanceOverview> financeOverview({required String yearMonth}) async {
    final data = await client.get(
      '/admin/finance/overview',
      query: {'yearMonth': yearMonth},
    );
    return AdminFinanceOverview.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<Paginated<AdminFinanceMovement>> financeMovements({
    required String yearMonth,
    int page = 1,
    int limit = 8,
  }) async {
    final data = await client.get(
      '/admin/finance/movements',
      query: {
        'yearMonth': yearMonth,
        'page': '$page',
        'limit': '$limit',
      },
    );
    return Paginated.fromJson(
      Map<String, dynamic>.from(data as Map),
      AdminFinanceMovement.fromJson,
    );
  }

  @override
  Future<void> createFinanceEntry({
    required AdminFinanceDirection direction,
    required String description,
    required double amountBrl,
    required AdminFinanceCategory category,
    required String occurredAt,
    String? notes,
  }) async {
    await client.post(
      '/admin/finance/entries',
      body: {
        'direction': direction.apiValue,
        'description': description.trim(),
        'amountBrl': amountBrl,
        'category': category.apiValue,
        'occurredAt': occurredAt,
        if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
      },
    );
  }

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
  }) async {
    await client.post(
      '/admin/venues/$venueId/publications',
      body: {
        'imageUrl': imageUrl,
        'title': title,
        'description': description,
        'tier': tier,
        'dates': dates,
        'pushEnabled': pushEnabled,
        if (vipPublications.isNotEmpty) 'vipPublications': vipPublications,
        'creditMode': creditMode,
        'idempotencyKey': idempotencyKey,
      },
    );
  }

  @override
  Future<AdminVenueProfile> venueProfile(String venueId) async {
    final data = await client.get('/admin/venues/$venueId/profile');
    return AdminVenueProfile.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminVenueProfile> saveVenueProfile(
    String venueId,
    Map<String, dynamic> body,
  ) async {
    final data = await client.patch('/admin/venues/$venueId/profile', body: body);
    return AdminVenueProfile.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminVenuePhoto> addVenuePhoto(
    String venueId, {
    required String url,
    required String kind,
  }) async {
    final data = await client.post(
      '/admin/venues/$venueId/photos',
      body: {'url': url, 'kind': kind},
    );
    return AdminVenuePhoto.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<void> removeVenuePhoto(String venueId, String photoId) async {
    await client.delete('/admin/venues/$venueId/photos/$photoId');
  }

  @override
  Future<String> uploadMedia({
    required Uint8List bytes,
    required String filename,
    String? mimeType,
  }) async {
    final uri = Uri.parse('${ApiConfig.baseUrl}/uploads');
    final request = http.MultipartRequest('POST', uri);
  final headers = <String, String>{
      'Accept': 'application/json',
    };
    final token = client.authToken;
    if (token != null && token.isNotEmpty) {
      headers['Authorization'] = 'Bearer $token';
    }
    request.headers.addAll(headers);
    request.files.add(
      http.MultipartFile.fromBytes('file', bytes, filename: filename),
    );
    final streamed = await request.send().timeout(const Duration(seconds: 90));
    final response = await http.Response.fromStream(streamed);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw ApiException(
        response.statusCode == 401
            ? 'Sessão expirada. Entre novamente.'
            : 'Falha ao enviar arquivo.',
        statusCode: response.statusCode,
      );
    }
    final body = response.body.isEmpty ? null : jsonDecode(response.body);
    if (body is Map) {
      final url = body['url']?.toString();
      if (url != null && url.isNotEmpty) return url;
    }
    throw ApiException('Resposta inválida do servidor.');
  }

  @override
  Future<List<AdminEventoSection>> eventoSections() async {
    final data = await client.get('/admin/evento/sections');
    return parseAdminEventoSections(data);
  }

  @override
  Future<AdminEventoSnapshot> eventoUsers({String? section}) async {
    final data = await client.get(
      '/admin/evento/users',
      query: {if (section != null && section.isNotEmpty) 'section': section},
    );
    return AdminEventoSnapshot.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminEventoSnapshot> eventoFeed({
    required String since,
    String? section,
  }) async {
    final data = await client.get(
      '/admin/evento/feed',
      query: {
        'since': since,
        if (section != null && section.isNotEmpty) 'section': section,
      },
    );
    return AdminEventoSnapshot.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<void> eventoSetChecked(
    String userId, {
    required bool checked,
    String? section,
  }) async {
    await client.patch(
      '/admin/evento/users/$userId/checked',
      body: {
        'checked': checked,
        if (section != null && section.isNotEmpty) 'section': section,
      },
    );
  }

  @override
  Future<List<String>> listVenueCategories() async {
    final data = await client.get('/venues/catalog/categories');
    if (data is! List) return const [];
    return data.map((e) => e.toString()).toList();
  }

  @override
  Future<List<Map<String, dynamic>>> searchLocationCities(String query) async {
    final data = await client.get('/locations/cities', query: {'q': query.trim()});
    if (data is! List) return const [];
    return [for (final item in data) Map<String, dynamic>.from(item as Map)];
  }

  @override
  Future<List<Map<String, dynamic>>> listStandardProfiles() async {
    final data = await client.get('/admin/venues/standard-profiles');
    if (data is! List) return const [];
    return [for (final item in data) Map<String, dynamic>.from(item as Map)];
  }

  @override
  Future<Map<String, dynamic>> createStandardProfile(Map<String, dynamic> body) async {
    final data = await client.post('/admin/venues/standard-profiles', body: body);
    return Map<String, dynamic>.from(data as Map);
  }

  @override
  Future<Map<String, dynamic>> publishStandardProfile(String venueId) async {
    final data = await client.post('/admin/venues/standard-profiles/$venueId/publish');
    return Map<String, dynamic>.from(data as Map);
  }

  @override
  Future<Map<String, dynamic>> unpublishStandardProfile(String venueId) async {
    final data = await client.post('/admin/venues/standard-profiles/$venueId/unpublish');
    return Map<String, dynamic>.from(data as Map);
  }

  @override
  Future<List<Map<String, dynamic>>> listVenueClaims({String? status}) async {
    final data = await client.get(
      '/admin/venue-claims',
      query: {if (status != null && status.isNotEmpty) 'status': status},
    );
    if (data is! List) return const [];
    return [for (final item in data) Map<String, dynamic>.from(item as Map)];
  }

  @override
  Future<void> rejectVenueClaim(String claimId) async {
    await client.post('/admin/venue-claims/$claimId/reject');
  }

  @override
  Future<Map<String, dynamic>> approveVenueClaim(
    String claimId, {
    String? approvedEmail,
    bool sendEmail = true,
  }) async {
    final data = await client.post(
      '/admin/venue-claims/$claimId/approve',
      body: {
        if (approvedEmail != null && approvedEmail.trim().isNotEmpty)
          'approvedEmail': approvedEmail.trim(),
        'sendEmail': sendEmail,
      },
    );
    return Map<String, dynamic>.from(data as Map);
  }

  @override
  Future<void> revokeVenueClaimInvite(String claimId) async {
    await client.post('/admin/venue-claims/$claimId/revoke-invite');
  }

  @override
  Future<Paginated<AdminCreditGrantVenueOption>> searchCreditGrantVenues({
    int page = 1,
    int limit = 20,
    String? query,
    String? city,
    String? state,
  }) async {
    final data = await client.get(
      '/admin/credit-grants/venues',
      query: {
        'page': '$page',
        'limit': '$limit',
        if (query != null && query.trim().isNotEmpty) 'q': query.trim(),
        if (city != null && city.trim().isNotEmpty) 'city': city.trim(),
        if (state != null && state.trim().isNotEmpty) 'state': state.trim(),
      },
    );
    return Paginated.fromJson(
      Map<String, dynamic>.from(data as Map),
      (item) => AdminCreditGrantVenueOption.fromJson(item),
    );
  }

  @override
  Future<AdminCreditGrantVenueOption> creditGrantVenueWallet(String venueId) async {
    final data = await client.get('/admin/credit-grants/venues/$venueId');
    return AdminCreditGrantVenueOption.fromJson(
      Map<String, dynamic>.from(data as Map),
    );
  }

  @override
  Future<AdminCreditGrantRecord> createCreditGrant({
    required String venueId,
    required int commonCredits,
    required int vipCredits,
    required String reason,
    required String idempotencyKey,
  }) async {
    final data = await client.post(
      '/admin/credit-grants',
      body: {
        'venueId': venueId,
        'commonCredits': commonCredits,
        'vipCredits': vipCredits,
        'reason': reason,
        'idempotencyKey': idempotencyKey,
      },
    );
    return AdminCreditGrantRecord.fromJson(Map<String, dynamic>.from(data as Map));
  }

  @override
  Future<AdminCreditGrantHistory> creditGrants({
    int page = 1,
    int limit = 20,
    String? venueId,
    String? from,
    String? to,
    String? creditKind,
  }) async {
    final data = await client.get(
      '/admin/credit-grants',
      query: {
        'page': '$page',
        'limit': '$limit',
        if (venueId != null && venueId.isNotEmpty) 'venueId': venueId,
        if (from != null && from.isNotEmpty) 'from': from,
        if (to != null && to.isNotEmpty) 'to': to,
        if (creditKind != null && creditKind.isNotEmpty) 'creditKind': creditKind,
      },
    );
    final map = Map<String, dynamic>.from(data as Map);
    final totals = map['totals'];
    final pageData = Paginated.fromJson(
      map,
      (item) => AdminCreditGrantRecord.fromJson(item),
    );
    final totalCommon = totals is Map ? asInt(totals['commonCredits']) : 0;
    final totalVip = totals is Map ? asInt(totals['vipCredits']) : 0;
    return AdminCreditGrantHistory(
      page: pageData,
      totalCommonCredits: totalCommon,
      totalVipCredits: totalVip,
    );
  }
}
