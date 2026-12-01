import 'package:after_admin/data/admin_dashboard.dart';
import 'package:flutter_test/flutter_test.dart';

import 'helpers.dart';

void main() {
  test('parsing do dashboard segue o contrato da API', () {
    final dashboard = AdminDashboard.fromJson(
      Map<String, dynamic>.from(sampleDashboardJson),
    );
    expect(dashboard.totals.accounts, 3);
    expect(dashboard.totals.users, 2);
    expect(dashboard.totals.venues, 1);
    expect(dashboard.month.yearMonth, '2026-09');
    expect(dashboard.month.paidPurchases, 3);
    expect(dashboard.month.creditsSold, 16);
    expect(dashboard.month.grossRevenueBrl, 340);
    expect(dashboard.month.revenueByProvider.googlePlay, 25);
    expect(dashboard.month.revenueByProvider.appStore, 200);
    expect(dashboard.month.revenueByProvider.pix, 115);
    expect(dashboard.month.revenueByProvider.card, 0);
    expect(dashboard.refundPosition.paidSalesBrl, 340);
    expect(dashboard.refundPosition.fullRefundsBrl, 34.9);
    expect(dashboard.refundPosition.partialRefundsBrl, 10.1);
    expect(dashboard.refundPosition.partialsWithoutAmount, 1);
    expect(dashboard.refundPosition.refundReviewsOpen, 0);
    expect(dashboard.refundPosition.revenueAfterRefundsBrl, 329.9);
    expect(dashboard.refundPosition.revenueComplete, isFalse);
    expect(dashboard.month.grossRevenueBrl, 340);
    expect(dashboard.history.first.yearMonth, '2026-08');
    expect(dashboard.recentAccounts.last.venueName, 'Bar Central');
    expect(dashboard.recentSales.first.provider, 'pix');
    expect(dashboard.warnings, isEmpty);
    expect(dashboard.insights.reportsCreated, 7);
    expect(dashboard.insights.reportsPending, 2);
    expect(dashboard.insights.topCitiesNewAccounts.first.city, 'Curitiba');
    expect(dashboard.insights.topVenueCategories.first.category, 'Restaurante');
    expect(dashboard.insights.topCitiesRegistered.first.count, 40);
    expect(dashboard.insights.topVenueCategoriesRegistered.first.count, 20);
  });
}
