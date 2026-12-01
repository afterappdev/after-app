import 'package:flutter/foundation.dart';

import '../../core/network/api_client.dart';
import '../../data/admin_api.dart';
import '../../data/admin_dashboard.dart';
import '../../data/admin_sale.dart';
import '../../data/admin_sales_summary.dart';

class SalesMonthMetrics {
  const SalesMonthMetrics({
    required this.yearMonth,
    required this.grossRevenueBrl,
    required this.revenue,
    required this.creditsByProvider,
    required this.commonCredits,
    required this.vipCredits,
  });

  final String yearMonth;
  final double grossRevenueBrl;
  final ProviderRevenue revenue;
  final ProviderCreditCounts creditsByProvider;
  final int commonCredits;
  final int vipCredits;
}

class SalesController extends ChangeNotifier {
  SalesController(this.api) {
    monthOptions = _buildMonthOptions(24);
    yearMonth = monthOptions.first;
  }

  static const int listPageSize = 8;

  final AdminApi api;

  final List<AdminSale> items = [];
  late final List<String> monthOptions;
  late String yearMonth;
  String? provider;
  String? status;
  int page = 1;
  int totalPages = 1;
  int totalItems = 0;
  int pageLimit = listPageSize;
  bool loading = false;
  bool loadingMetrics = false;
  String? error;
  SalesMonthMetrics? monthMetrics;

  bool get _metricsEligible => provider == null && status == null;

  Future<void> load({bool refresh = true, int? targetPage}) async {
    final pageToLoad = targetPage ?? (refresh ? 1 : page);
    if (refresh && targetPage == null) {
      loading = items.isEmpty;
      error = null;
      notifyListeners();
    } else {
      loading = true;
      error = null;
      notifyListeners();
    }
    final range = _monthRangeYmd(yearMonth);
    try {
      final result = await api.sales(
        page: pageToLoad,
        limit: listPageSize,
        provider: provider,
        status: status,
        from: range.$1,
        to: range.$2,
      );
      items
        ..clear()
        ..addAll(result.items);
      page = result.page;
      totalPages = result.totalPages;
      totalItems = result.total;
      pageLimit = result.limit;
      error = null;
    } on ApiException catch (e) {
      error = e.message;
    } finally {
      loading = false;
      notifyListeners();
    }
    if (error == null) {
      await _loadMonthMetrics();
    }
  }

  Future<void> goToPage(int targetPage) async {
    if (targetPage < 1 || targetPage > totalPages || targetPage == page) return;
    await load(refresh: false, targetPage: targetPage);
  }

  Future<void> _loadMonthMetrics() async {
    if (!_metricsEligible) {
      if (monthMetrics != null) {
        monthMetrics = null;
        notifyListeners();
      }
      return;
    }
    loadingMetrics = true;
    notifyListeners();
    try {
      final summary = await api.salesSummary(yearMonth: yearMonth);
      monthMetrics = SalesMonthMetrics(
        yearMonth: summary.yearMonth ?? yearMonth,
        grossRevenueBrl: summary.grossRevenueBrl,
        revenue: summary.revenueByProvider,
        creditsByProvider: summary.creditsByProvider,
        commonCredits: summary.commonCredits,
        vipCredits: summary.vipCredits,
      );
    } catch (_) {
      monthMetrics = null;
    } finally {
      loadingMetrics = false;
      notifyListeners();
    }
  }

  void setYearMonth(String value) {
    if (yearMonth == value) return;
    yearMonth = value;
    load();
  }

  void setProvider(String? value) {
    provider = value;
    load();
  }

  void setStatus(String? value) {
    status = value;
    load();
  }

  List<String> _buildMonthOptions(int count) {
    final now = DateTime.now();
    final options = <String>[];
    var cursor = DateTime(now.year, now.month);
    for (var i = 0; i < count; i++) {
      options.add(_formatYearMonth(cursor));
      cursor = DateTime(cursor.year, cursor.month - 1);
    }
    return options;
  }

  String _formatYearMonth(DateTime value) {
    return '${value.year.toString().padLeft(4, '0')}-${value.month.toString().padLeft(2, '0')}';
  }

  (String, String) _monthRangeYmd(String ym) {
    final parts = ym.split('-');
    final year = int.parse(parts[0]);
    final month = int.parse(parts[1]);
    final start = DateTime(year, month, 1);
    final end = DateTime(year, month + 1, 0);
    String ymd(DateTime d) =>
        '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
    return (ymd(start), ymd(end));
  }
}
