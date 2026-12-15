import 'package:after_admin/data/admin_accounts_stats.dart';
import 'package:after_admin/features/accounts/accounts_overview.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

void main() {
  setUpAll(() async {
    await initializeDateFormatting('pt_BR');
  });

  testWidgets('porcentagem da categoria usa o total das categorias', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1200, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AccountsDistributionCards(
            loading: false,
            isUsers: false,
            selectedCity: null,
            stats: const AdminAccountsStats(
              totals: AdminAccountsTotals(users: 100, venues: 9, accounts: 109),
              usersByAgeBand: [],
              venuesByCategory: [
                CountBucket(key: 'Cafeterias e Padarias', count: 44),
                CountBucket(key: 'Restaurantes', count: 27),
                CountBucket(key: 'Bares e Botecos', count: 23),
                CountBucket(key: 'Sorveterias e Açaí', count: 19),
                CountBucket(key: 'Churrascarias e Steakhouses', count: 7),
                CountBucket(key: 'Baladas e Boates', count: 5),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.pump();

    expect(find.text('489%'), findsNothing);
    expect(find.text('300%'), findsNothing);
    expect(find.text('35%'), findsOneWidget);
    expect(find.text('22%'), findsOneWidget);
    expect(find.text('4%'), findsOneWidget);
    final totals = tester
        .widgetList<RichText>(find.byType(RichText))
        .map((text) => text.text.toPlainText())
        .join('\n');
    expect(totals, contains('125'));
  });
}
