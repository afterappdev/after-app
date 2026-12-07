import 'json_util.dart';

class AdminAccountDeletionEntry {
  const AdminAccountDeletionEntry({
    required this.id,
    this.userId,
    required this.name,
    required this.email,
    required this.role,
    this.city,
    this.state,
    this.venueName,
    this.venueId,
    this.source,
    this.deletedAt,
    this.requestedAt,
    this.expiresAt,
  });

  final String id;
  final String? userId;
  final String name;
  final String email;
  final String role;
  final String? city;
  final String? state;
  final String? venueName;
  final String? venueId;
  final String? source;
  final DateTime? deletedAt;
  final DateTime? requestedAt;
  final DateTime? expiresAt;

  bool get isPending => requestedAt != null && deletedAt == null;

  String get displayName {
    final venue = venueName?.trim();
    if (role == 'VENUE' && venue != null && venue.isNotEmpty) return venue;
    return name;
  }

  String get sourceLabel {
    return switch (source?.toUpperCase()) {
      'ADMIN' => 'Admin',
      'SELF_SERVICE' => 'Próprio usuário',
      _ => '—',
    };
  }

  factory AdminAccountDeletionEntry.fromJson(Map<String, dynamic> json) {
    return AdminAccountDeletionEntry(
      id: asString(json['id']),
      userId: json['userId']?.toString(),
      name: asString(json['name']),
      email: asString(json['email']),
      role: asString(json['role']),
      city: json['city']?.toString(),
      state: json['state']?.toString(),
      venueName: json['venueName']?.toString(),
      venueId: json['venueId']?.toString(),
      source: json['source']?.toString(),
      deletedAt: asDateTime(json['deletedAt']),
      requestedAt: asDateTime(json['requestedAt']),
      expiresAt: asDateTime(json['expiresAt']),
    );
  }
}

class AdminPendingDeletion {
  const AdminPendingDeletion({
    required this.requestedAt,
    required this.expiresAt,
  });

  final DateTime requestedAt;
  final DateTime expiresAt;

  factory AdminPendingDeletion.fromJson(Map<String, dynamic> json) {
    return AdminPendingDeletion(
      requestedAt: asDateTime(json['requestedAt']) ?? DateTime.now(),
      expiresAt: asDateTime(json['expiresAt']) ?? DateTime.now(),
    );
  }
}
