import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../core/network/api_client.dart';
import '../../data/admin_api.dart';
import '../../data/admin_coupon.dart';

class CouponsController extends ChangeNotifier {
  CouponsController(this.api);

  static const int listPageSize = 8;

  final AdminApi api;

  final List<AdminCoupon> items = [];
  int page = 1;
  int totalPages = 1;
  int totalItems = 0;
  int pageLimit = listPageSize;
  bool loading = false;
  String? error;
  String filter = 'all';
  String query = '';
  Timer? _debounce;

  List<AdminCoupon> get visibleItems {
    final normalized = query.trim().toLowerCase();
    return items.where((c) {
      final matchesQuery =
          normalized.isEmpty || c.code.toLowerCase().contains(normalized);
      if (!matchesQuery) return false;
      switch (filter) {
        case 'active':
          return c.statusLabel == 'Ativo';
        case 'inactive':
          return c.statusLabel == 'Inativo' || c.statusLabel == 'Agendado';
        case 'expired':
          return c.statusLabel == 'Expirado';
        default:
          return true;
      }
    }).toList();
  }

  void setFilter(String value) {
    filter = value;
    notifyListeners();
  }

  void setQuery(String value) {
    query = value;
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 250), notifyListeners);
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
      final result = await api.coupons(page: pageToLoad, limit: listPageSize);
      items
        ..clear()
        ..addAll(result.items);
      page = result.page;
      totalPages = result.totalPages == 0 ? 1 : result.totalPages;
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

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }
}
