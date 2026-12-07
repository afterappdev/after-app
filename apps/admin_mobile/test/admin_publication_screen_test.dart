import 'package:after_admin/data/admin_account.dart';
import 'package:after_admin/features/accounts/admin_publication_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final venue = AdminVenueSummary(
    id: 'venue-1',
    name: 'Bar do Centro',
    city: 'São Paulo',
    state: 'SP',
    creditBalance: 4,
    vipCreditBalance: 2,
  );

  testWidgets('formulário segue o fluxo do After web', (tester) async {
    tester.view.physicalSize = const Size(420, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(home: AdminPublicationScreen(venue: venue)),
    );

    expect(find.text('Créditos e publicações'), findsOneWidget);
    expect(find.text('Nova publicação'), findsOneWidget);
    expect(find.text('1. Upload da imagem'), findsOneWidget);
    expect(find.text('Toque para selecionar uma imagem'), findsOneWidget);
    expect(find.text('2. Título e descrição'), findsOneWidget);
    expect(find.text('Título da promoção'), findsOneWidget);
    expect(find.text('3. Plano'), findsOneWidget);
    expect(find.text('4. Datas'), findsOneWidget);
    expect(find.text('Publicar na HOME'), findsOneWidget);
    expect(find.textContaining('Custo estimado:'), findsOneWidget);
    expect(find.text('4'), findsWidgets);
    expect(find.text('2'), findsWidgets);

    await tester.ensureVisible(find.byKey(const Key('pub-next-month')));
    await tester.tap(find.byKey(const Key('pub-next-month')));
    await tester.pump();
    await tester.ensureVisible(find.byKey(const ValueKey('pub-day-10')));
    await tester.tap(find.byKey(const ValueKey('pub-day-10')));
    await tester.pump();
    expect(find.textContaining('Selecionadas:'), findsOneWidget);
    expect(find.textContaining('crédito(s) comum (1 dia(s) × 1)'), findsOneWidget);

    await tester.ensureVisible(find.text('VIP'));
    await tester.tap(find.text('VIP'));
    await tester.pump();
    expect(find.text('5. Horário push VIP'), findsOneWidget);
    expect(find.text('11:00 (horário oficial)'), findsOneWidget);
    expect(find.textContaining('crédito(s) VIP (1 dia(s) × 1)'), findsOneWidget);
  });
}
