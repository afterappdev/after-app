import '../core/network/api_client.dart';
import 'admin_account.dart';
import 'admin_accounts_stats.dart';
import 'admin_city_scope.dart';
import 'admin_coupon.dart';
import 'admin_dashboard.dart';
import 'admin_finance.dart';
import 'admin_sales_summary.dart';
import 'admin_report.dart';
import 'admin_sale.dart';
import 'admin_session.dart';
import 'admin_credit_grant.dart';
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

  Future<void> deleteAccount(String id);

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
    int limit = 20,
  });

  Future<void> createFinanceEntry({
    required AdminFinanceDirection direction,
    required String description,
    required double amountBrl,
    required AdminFinanceCategory category,
    required String occurredAt,
    String? notes,
  });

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
  Future<void> deleteAccount(String id) async {
    await client.delete('/admin/accounts/$id');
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
  }) async {
    final start = startsAt != null && startsAt.isNotEmpty ? startsAt : null;
    final end = expiresAt != null && expiresAt.isNotEmpty ? expiresAt : null;
    final body = <String, dynamic>{
      'code': code.trim(),
      'kind': kind == AdminCouponKind.purchaseDiscount
          ? 'PURCHASE_DISCOUNT'
          : 'CREDIT_GRANT',
      'active': active,
      'maxRedemptionsPerVenue': maxRedemptionsPerVenue,
      if (start != null) 'startsAt': start,
      if (end != null) 'expiresAt': end,
      if (maxRedemptions != null) 'maxRedemptions': maxRedemptions,
    };
    if (kind == AdminCouponKind.creditGrant) {
      body['creditAmount'] = creditAmount;
      body['creditKind'] = creditKind.apiValue;
    } else {
      final selected =
          discountType ?? AdminPurchaseDiscountType.percent;
      body['discountType'] = selected.apiValue;
      if (selected == AdminPurchaseDiscountType.percent) {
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
    int limit = 20,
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
        'description': description,
        'amountBrl': amountBrl,
        'category': category.apiValue,
        'occurredAt': occurredAt,
        if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
      },
    );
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
    final map = Map<String, dynamic>.from(data as Map);
    return AdminCreditGrantVenueOption.fromJson(map);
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
