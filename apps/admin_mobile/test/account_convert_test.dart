import 'package:after_admin/data/admin_account.dart';
import 'package:after_admin/data/admin_api.dart';
import 'package:after_admin/features/accounts/account_detail_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:provider/provider.dart';

class _ConvertApi implements AdminApi {
  _ConvertApi(this.detail);

  AdminAccountDetail detail;
  int conversions = 0;

  @override
  Future<AdminAccountDetail> account(String id) async => detail;

  @override
  Future<AdminAccountDetail> convertAccountToUser(String id) async {
    conversions++;
    detail = AdminAccountDetail(
      id: detail.id,
      name: detail.name,
      email: detail.email,
      role: 'USER',
      state: detail.state,
      city: detail.city,
      createdAt: detail.createdAt,
      updatedAt: detail.updatedAt,
    );
    return detail;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError();
}

AdminAccountDetail _venueAccount() {
  final when = DateTime.utc(2026, 12, 2, 22, 17);
  return AdminAccountDetail(
    id: 'u-venue',
    name: 'Bar Errado',
    email: 'bar@after.local',
    role: 'VENUE',
    state: 'SP',
    city: 'Campinas',
    createdAt: when,
    updatedAt: when,
  );
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('pt_BR');
  });

  testWidgets('estabelecimento pode virar usuário comum', (tester) async {
    tester.view.physicalSize = const Size(420, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final api = _ConvertApi(_venueAccount());
    await tester.pumpWidget(
      Provider<AdminApi>.value(
        value: api,
        child: const MaterialApp(home: AccountDetailScreen(id: 'u-venue')),
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(find.text('Estabelecimento'), findsOneWidget);
    expect(find.byKey(const Key('admin-convert-to-user')), findsOneWidget);

    await tester.tap(find.byKey(const Key('admin-convert-to-user')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('admin-convert-confirm')));
    await tester.pump();
    await tester.pump();

    expect(api.conversions, 1);
    expect(find.text('Usuário'), findsOneWidget);
    expect(find.byKey(const Key('admin-convert-to-user')), findsNothing);
    expect(find.text('Conta convertida em usuário comum.'), findsOneWidget);
  });

  testWidgets('usuário comum não oferece conversão', (tester) async {
    tester.view.physicalSize = const Size(420, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final when = DateTime.utc(2026, 12, 2, 22, 17);
    final api = _ConvertApi(
      AdminAccountDetail(
        id: 'u1',
        name: 'Ana',
        email: 'ana@after.local',
        role: 'USER',
        state: 'SP',
        city: 'Campinas',
        createdAt: when,
        updatedAt: when,
      ),
    );
    await tester.pumpWidget(
      Provider<AdminApi>.value(
        value: api,
        child: const MaterialApp(home: AccountDetailScreen(id: 'u1')),
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(find.byKey(const Key('admin-convert-to-user')), findsNothing);
  });
}
