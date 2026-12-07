import 'package:after_admin/features/accounts/admin_venue_categories.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('presentCategoryLabel mapeia legado para catálogo', () {
    expect(
      presentCategoryLabel('🎯 Lazer e Diversão'),
      '⚽ Esportes, Lazer e Jogos',
    );
    expect(
      venueCategoryListLabel('🎯 Lazer e Diversão'),
      '⚽ Esportes, Lazer e Jogos',
    );
  });
}