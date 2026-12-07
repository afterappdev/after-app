import 'package:after_admin/data/admin_account.dart';
import 'package:after_admin/data/admin_api.dart';
import 'package:after_admin/features/accounts/account_detail_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:provider/provider.dart';

class _DetailApi implements AdminApi {
  _DetailApi(this.detail);

  final AdminAccountDetail detail;

  @override
  Future<AdminAccountDetail> account(String id) async => detail;

  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError();
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('pt_BR');
  });

  testWidgets('painel do usuário mostra a foto e a faixa etária', (tester) async {
    tester.view.physicalSize = const Size(420, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final detail = AdminAccountDetail(
      id: 'u1',
      name: 'Stéfani Ruiz',
      email: 'stefanilopesruiz@gmail.com',
      role: 'USER',
      state: 'SP',
      city: 'São José do Rio Preto',
      createdAt: DateTime.utc(2026, 12, 2, 22, 17),
      updatedAt: DateTime.utc(2026, 12, 2, 22, 17),
      avatarUrl: 'https://cdn.example/stefani.jpg',
      ageBand: 'AGE_19_35',
    );

    await tester.pumpWidget(
      Provider<AdminApi>.value(
        value: _DetailApi(detail),
        child: const MaterialApp(home: AccountDetailScreen(id: 'u1')),
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(find.text('19 – 35'), findsOneWidget);
    expect(find.text('Não informado'), findsNothing);
    final image = tester.widget<Image>(find.byKey(const Key('admin-account-avatar')));
    expect((image.image as NetworkImage).url, 'https://cdn.example/stefani.jpg');
    expect(image.width, 128);
    expect(image.height, 128);
  });
}
