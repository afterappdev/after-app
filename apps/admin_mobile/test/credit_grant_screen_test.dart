import 'package:after_admin/data/admin_api.dart';
import 'package:after_admin/features/accounts/credit_grant_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'helpers.dart';

void main() {
  testWidgets('tela Conceder créditos exibe busca e campos', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Provider<AdminApi>.value(
            value: FakeAdminApi(),
            child: const CreditGrantScreen(),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Conceder créditos'), findsOneWidget);
    expect(find.text('Buscar estabelecimento'), findsOneWidget);
    expect(find.text('Créditos comuns'), findsOneWidget);
    expect(find.text('Créditos VIP'), findsOneWidget);
    expect(find.text('Motivo (obrigatório)'), findsOneWidget);
  });
}