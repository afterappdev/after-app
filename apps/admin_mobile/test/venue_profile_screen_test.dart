import 'package:after_admin/data/admin_api.dart';
import 'package:after_admin/data/admin_venue_profile.dart';
import 'package:after_admin/features/accounts/venue_profile_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'helpers.dart';

Future<void> _fill(WidgetTester tester, Key key, String value) async {
  final finder = find.byKey(key);
  await tester.scrollUntilVisible(
    finder,
    400,
    scrollable: find.byType(Scrollable).first,
  );
  await tester.enterText(finder, value);
}

void main() {
  testWidgets('salva nome, endereço, contatos, horários e cardápio', (tester) async {
    tester.view.physicalSize = const Size(900, 2200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final api = FakeAdminApi()
      ..venueProfileData = const AdminVenueProfile(
        id: 'v1',
        name: 'Bar Central',
        city: 'Campinas',
        state: 'SP',
        category: '🍻 Bares e Botecos',
        contacts: {},
        hoursJson: {},
        photos: [],
        missingForProfile: ['logo cadastrada', 'endereço no perfil (campo address em contacts)'],
      );

    await tester.pumpWidget(
      Provider<AdminApi>.value(
        value: api,
        child: const MaterialApp(home: VenueProfileScreen(venueId: 'v1')),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.textContaining('logo cadastrada'), findsOneWidget);
    expect(find.text('Bar Central'), findsOneWidget);

    await _fill(tester, const Key('venue-profile-address'), 'Rua A, 10');
    await _fill(tester, const Key('venue-profile-phone'), '11999999999');
    await _fill(tester, const Key('venue-profile-menu'), 'https://cardapio.example');
    final save = find.byKey(const Key('venue-profile-save'));
    await tester.scrollUntilVisible(
      save,
      400,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.ensureVisible(save);
    await tester.tap(save, warnIfMissed: false);
    await tester.pumpAndSettle();

    expect(api.lastVenueProfileId, 'v1');
    final body = api.lastVenueProfileSave!;
    expect(body['name'], 'Bar Central');
    expect(body['city'], 'Campinas');
    expect(body['state'], 'SP');
    expect(body['menuUrl'], 'https://cardapio.example');
    expect(body['category'], '🍻 Bares e Botecos');
    expect(body['contacts'], {
      'phone': '11999999999',
      'whatsapp': '',
      'instagram': '',
      'address': 'Rua A, 10',
    });
    final hours = body['hoursJson'] as Map<String, dynamic>;
    expect(hours['mon'], {'open': '10:00', 'close': '22:00'});
    expect(find.text('Perfil público salvo'), findsOneWidget);
  });
}
