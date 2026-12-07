/// Mapeia categoria gravada no banco para rótulo do catálogo atual (picker / prévia).
String? categoryPickerLabel(String? stored, List<String> catalog) {
  final raw = stored?.trim() ?? '';
  if (raw.isEmpty) return null;

  const renames = <String, String>{
    '🎯 Lazer e Diversão': '⚽ Esportes, Lazer e Jogos',
    'Lazer e Diversão': '⚽ Esportes, Lazer e Jogos',
    '🎯 Jogos, Lazer e Diversão': '⚽ Esportes, Lazer e Jogos',
    'Jogos, Lazer e Diversão': '⚽ Esportes, Lazer e Jogos',
    '🎭 Entretenimento e Eventos': '🎭 Divulgador de Eventos',
    'Entretenimento e Eventos': '🎭 Divulgador de Eventos',
    '☕ Cafeterias e Docerias': '☕ Cafeterias e Padarias',
    'Cafeterias e Docerias': '☕ Cafeterias e Padarias',
    '🍣 Culinária Internacional': '🍣 Culinária Asiática',
    'Culinária Internacional': '🍣 Culinária Asiática',
    '🍔 Hamburguerias': '🍔 Hamburguerias e Lanchonetes',
    'Hamburguerias': '🍔 Hamburguerias e Lanchonetes',
    '🎡 Food Park': '🍴 Food Park',
    'Food Park': '🍴 Food Park',
    '🎶 Karaokê': '🎤 Karaokê',
    'Karaokê': '🎤 Karaokê',
    '🍨 Sorveterias e Açaí': '🍦 Sorveterias e Açaí',
    'Sorveterias e Açaí': '🍦 Sorveterias e Açaí',
  };

  final mapped = renames[raw] ?? raw;
  if (catalog.contains(mapped)) return mapped;
  if (catalog.contains(raw)) return raw;
  return mapped;
}

String presentCategoryLabel(String? value) {
  if (value == null || value.trim().isEmpty) return '';
  return categoryPickerLabel(value, const []) ?? value.trim();
}

/// Rótulo para tabelas/cards do admin (valor gravado → catálogo atual).
String venueCategoryListLabel(String? stored) {
  final label = presentCategoryLabel(stored);
  if (label.isEmpty) return 'Não informado';
  return label;
}