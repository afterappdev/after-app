import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../core/formatters/admin_formatters.dart';
import '../../core/network/api_client.dart';
import '../../data/admin_api.dart';
import '../../data/admin_report.dart';

class ReportsController extends ChangeNotifier {
  ReportsController(this.api);

  static const int listPageSize = 8;

  final AdminApi api;

  final List<AdminReport> items = [];
  String? status = 'PENDING';
  String? targetType;
  String query = '';
  int page = 1;
  int totalPages = 1;
  int totalItems = 0;
  int pageLimit = listPageSize;
  bool loading = false;
  String? error;
  int pendingTotal = 0;
  int reviewingTotal = 0;
  int resolvedTotal = 0;
  Timer? _debounce;

  List<AdminReport> get visibleItems {
    final normalized = query.trim().toLowerCase();
    if (normalized.isEmpty) return items;
    return items.where((report) {
      final haystack = [
        report.id,
        report.targetId,
        report.targetLabel,
        report.description,
        report.reporterName,
        report.reporterId,
        reportReasonLabel(report.reason),
        reportTargetLabel(report.targetType),
      ].whereType<String>().join(' ').toLowerCase();
      return haystack.contains(normalized);
    }).toList();
  }

  Future<void> loadSummary() async {
    try {
      final pending = await api.reports(status: 'PENDING', limit: 1);
      final reviewing = await api.reports(status: 'REVIEWING', limit: 1);
      final resolved = await api.reports(status: 'RESOLVED', limit: 1);
      pendingTotal = pending.total;
      reviewingTotal = reviewing.total;
      resolvedTotal = resolved.total;
      notifyListeners();
    } on ApiException {
      // keep previous
    }
  }

  Future<void> load({bool refresh = true, int? targetPage}) async {
    final pageToLoad = targetPage ?? (refresh ? 1 : page);
    if (refresh && targetPage == null) {
      page = 1;
      loading = items.isEmpty;
      error = null;
      notifyListeners();
    } else {
      loading = true;
      error = null;
      notifyListeners();
    }
    try {
      final result = await api.reports(
        page: pageToLoad,
        limit: listPageSize,
        status: status,
        targetType: targetType,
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
  }

  Future<void> goToPage(int targetPage) async {
    if (targetPage < 1 || targetPage > totalPages || targetPage == page) return;
    await load(refresh: false, targetPage: targetPage);
  }

  void setStatus(String? value) {
    status = value;
    load();
  }

  void setTargetType(String? value) {
    targetType = value;
    load();
  }

  void setQuery(String value) {
    query = value;
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 250), notifyListeners);
  }

  void setSearchQuery(String value) => setQuery(value);

  Future<void> refreshAll() async {
    await loadSummary();
    await load();
  }

  Future<void> reportUpdated(AdminReportDetail detail) async {
    final index = items.indexWhere((item) => item.id == detail.id);
    if (index >= 0) {
      items[index] = detail;
      notifyListeners();
    }
    await refreshAll();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }
}
