import 'package:after_admin/data/admin_api.dart';
import 'package:after_admin/data/admin_coupon.dart';
import 'package:after_admin/data/paginated.dart';
import 'package:after_admin/features/coupons/coupon_form_screen.dart';
import 'package:after_admin/features/coupons/coupons_controller.dart';
import 'package:after_admin/features/coupons/coupons_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'helpers.dart';

class _CouponApi extends FakeAdminApi {
  _CouponApi(this.page);

  Paginated<AdminCoupon> page;
  int creates = 0;
  AdminCouponCreditKind? lastCreditKind;

  @override
  Future<Paginated<AdminCoupon>> coupons({int page = 1, int limit = 20}) async {
    return this.page;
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
    creates += 1;
    lastCreditKind = creditKind;
    if ((creditAmount ?? 0) <= 0) {
      throw Exception('inválido');
    }
    return AdminCoupon(
      id: 'c1',
      code: code.toUpperCase(),
      kind: kind,
      creditAmount: creditAmount,
      creditKind: creditKind,
      active: active,
      maxRedemptionsPerVenue: maxRedemptionsPerVenue,
      redemptionCount: 0,
      createdAt: DateTime.parse('2026-09-28T12:00:00.000Z'),
    );
  }
}

void main() {
  testWidgets('lista cupom com créditos e status', (tester) async {
    final api = _CouponApi(
      Paginated(
        items: [
          AdminCoupon(
            id: 'c1',
            code: 'AFTER2',
            kind: AdminCouponKind.creditGrant,
            creditAmount: 2,
            active: true,
            maxRedemptionsPerVenue: 1,
            redemptionCount: 0,
            createdAt: DateTime.parse('2026-09-28T12:00:00.000Z'),
          ),
        ],
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      ),
    );
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<AdminApi>.value(value: api),
          ChangeNotifierProvider(create: (_) => CouponsController(api)),
        ],
        child: const MaterialApp(home: Scaffold(body: CouponsScreen())),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(find.textContaining('AFTER2'), findsOneWidget);
    expect(find.textContaining('2 crédito'), findsOneWidget);
    final card = find.ancestor(
      of: find.text('AFTER2'),
      matching: find.byType(InkWell),
    );
    expect(
      find.descendant(of: card, matching: find.text('Ativo')),
      findsOneWidget,
    );
    expect(find.textContaining('Comum'), findsOneWidget);
  });

  testWidgets('formulário envia tipo VIP ao criar', (tester) async {
    tester.view.physicalSize = const Size(800, 1200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final api = _CouponApi(
      const Paginated(items: [], page: 1, limit: 20, total: 0, totalPages: 0),
    );
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<AdminApi>.value(value: api),
          ChangeNotifierProvider(create: (_) => CouponsController(api)),
        ],
        child: const MaterialApp(home: CouponFormScreen()),
      ),
    );
    await tester.enterText(find.byType(TextField).at(0), 'VIPCODE');
    await tester.enterText(find.byType(TextField).at(1), '3');
    await tester.tap(find.text('VIP'));
    await tester.pump();
    await tester.ensureVisible(find.text('Criar cupom'));
    await tester.tap(find.text('Criar cupom'));
    await tester.pump();
    await tester.tap(find.text('Criar'));
    await tester.pumpAndSettle();
    expect(api.creates, 1);
    expect(api.lastCreditKind, AdminCouponCreditKind.vip);
  });

  testWidgets('desktop: Novo cupom abre painel lateral', (tester) async {
    tester.view.physicalSize = const Size(1280, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final api = _CouponApi(
      const Paginated(items: [], page: 1, limit: 20, total: 0, totalPages: 0),
    );
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<AdminApi>.value(value: api),
          ChangeNotifierProvider(create: (_) => CouponsController(api)),
        ],
        child: const MaterialApp(home: Scaffold(body: CouponsScreen())),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Novo cupom'));
    await tester.pumpAndSettle();

    expect(
      find.text('Crie cupom de créditos ou de desconto na compra'),
      findsOneWidget,
    );
    expect(find.text('Código'), findsOneWidget);
  });

  testWidgets('formulário bloqueia créditos inválidos antes de criar', (tester) async {
    tester.view.physicalSize = const Size(800, 1200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final api = _CouponApi(
      const Paginated(items: [], page: 1, limit: 20, total: 0, totalPages: 0),
    );
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<AdminApi>.value(value: api),
          ChangeNotifierProvider(create: (_) => CouponsController(api)),
        ],
        child: const MaterialApp(home: CouponFormScreen()),
      ),
    );
    await tester.enterText(find.byType(TextField).at(0), 'AFTER2');
    await tester.enterText(find.byType(TextField).at(1), '0');
    await tester.ensureVisible(find.text('Criar cupom'));
    await tester.tap(find.text('Criar cupom'));
    await tester.pump();
    expect(api.creates, 0);
    expect(find.textContaining('maior que zero'), findsOneWidget);
  });
}
