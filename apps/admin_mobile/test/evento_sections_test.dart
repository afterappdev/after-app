import 'package:after_admin/data/admin_evento.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('seções vêm do objeto items e ganham rótulo AfterDay', () {
    final sections = parseAdminEventoSections({
      'items': [
        {'key': 'after-day-1', 'title': 'After Day 1#'},
        {'key': 'after-day-2', 'title': 'After Day 2#'},
      ],
    });

    expect(sections.map((section) => section.displayTitle).toList(), [
      'AfterDay 1#',
      'AfterDay 2#',
    ]);
  });

  test('lista crua também é aceita', () {
    final sections = parseAdminEventoSections([
      {'key': 'after-day-1', 'title': 'After Day 1#'},
    ]);

    expect(sections.single.displayTitle, 'AfterDay 1#');
  });

  test('resposta vazia usa o fallback', () {
    expect(parseAdminEventoSections({'items': []}).single.title, 'Participantes');
  });
}
