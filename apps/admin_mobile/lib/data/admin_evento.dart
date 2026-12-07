import 'json_util.dart';

/// Lista usada quando a API ainda não expõe `GET /admin/evento/sections`.
const kAdminEventoSectionsLegacyFallback = [
  AdminEventoSection(key: '', title: 'Participantes'),
];

class AdminEventoSection {
  const AdminEventoSection({required this.key, required this.title});

  final String key;
  final String title;

  /// Rótulo do botão. Os dias oficiais têm nome fixo, mesmo se a API
  /// ainda devolver o título antigo.
  String get displayTitle {
    switch (key) {
      case 'after-day-1':
        return 'AfterDay 1#';
      case 'after-day-2':
        return 'AfterDay 2#';
      default:
        final trimmed = title.trim();
        return trimmed.isEmpty ? 'Evento' : trimmed;
    }
  }

  factory AdminEventoSection.fromJson(Map<String, dynamic> json) {
    return AdminEventoSection(
      key: json['key']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
    );
  }
}

/// Aceita a lista crua ou `{ "items": [...] }`, que é o formato da API.
List<AdminEventoSection> parseAdminEventoSections(dynamic data) {
  final raw = data is List
      ? data
      : data is Map && data['items'] is List
          ? data['items'] as List
          : null;
  if (raw == null || raw.isEmpty) return kAdminEventoSectionsLegacyFallback;
  final sections = raw
      .whereType<Map>()
      .map((item) => AdminEventoSection.fromJson(Map<String, dynamic>.from(item)))
      .toList();
  if (sections.isEmpty) return kAdminEventoSectionsLegacyFallback;
  return sections;
}

class AdminEventoUser {
  const AdminEventoUser({
    required this.id,
    required this.name,
    required this.email,
    required this.city,
    required this.state,
    required this.createdAt,
  });

  final String id;
  final String name;
  final String email;
  final String city;
  final String state;
  final DateTime createdAt;

  factory AdminEventoUser.fromJson(Map<String, dynamic> json) {
    return AdminEventoUser(
      id: json['id']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      email: json['email']?.toString() ?? '',
      city: json['city']?.toString() ?? '',
      state: json['state']?.toString() ?? '',
      createdAt: asDateTime(json['createdAt']) ?? DateTime.now(),
    );
  }
}

class AdminEventoSnapshot {
  const AdminEventoSnapshot({
    required this.sectionKey,
    required this.total,
    required this.items,
    required this.truncated,
    required this.checks,
    required this.serverTime,
  });

  final String sectionKey;
  final int total;
  final List<AdminEventoUser> items;
  final bool truncated;
  final Map<String, bool> checks;
  final DateTime serverTime;

  factory AdminEventoSnapshot.fromJson(Map<String, dynamic> json) {
    final checksRaw = json['checks'];
  final checks = <String, bool>{};
  if (checksRaw is Map) {
    for (final entry in checksRaw.entries) {
      final value = entry.value;
      if (value is Map) {
        checks[entry.key.toString()] = value['checked'] == true;
      } else if (value is bool) {
        checks[entry.key.toString()] = value;
      }
    }
  }
    final itemsRaw = json['items'];
    final items = itemsRaw is List
        ? itemsRaw
            .map((e) => AdminEventoUser.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList()
        : <AdminEventoUser>[];
    return AdminEventoSnapshot(
      sectionKey: json['sectionKey']?.toString() ?? '',
      total: asInt(json['total']),
      items: items,
      truncated: json['truncated'] == true,
      checks: checks,
      serverTime: asDateTime(json['serverTime']) ?? DateTime.now(),
    );
  }
}