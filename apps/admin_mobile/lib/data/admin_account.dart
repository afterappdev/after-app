import 'admin_account_deletion.dart';
import 'json_util.dart';

class AdminAccount {
  const AdminAccount({
    required this.id,
    required this.name,
    required this.email,
    required this.role,
    required this.state,
    required this.city,
    required this.createdAt,
    this.venueId,
    this.venueName,
    this.ageBand,
    this.avatarUrl,
    this.venueCategory,
    this.venueLogoUrl,
    this.contactPhone,
  });

  final String id;
  final String name;
  final String email;
  final String role;
  final String state;
  final String city;
  final DateTime? createdAt;
  final String? venueId;
  final String? venueName;
  final String? ageBand;
  final String? avatarUrl;
  final String? venueCategory;
  final String? venueLogoUrl;
  final String? contactPhone;

  String get displayName {
    final venue = venueName?.trim();
    if (role == 'VENUE' && venue != null && venue.isNotEmpty) return venue;
    return name;
  }

  factory AdminAccount.fromJson(Map<String, dynamic> json) {
    return AdminAccount(
      id: asString(json['id']),
      name: asString(json['name']),
      email: asString(json['email']),
      role: asString(json['role']),
      state: asString(json['state']),
      city: asString(json['city']),
      createdAt: asDateTime(json['createdAt']),
      venueId: json['venueId']?.toString(),
      venueName: json['venueName']?.toString(),
      ageBand: json['ageBand']?.toString(),
      avatarUrl: json['avatarUrl']?.toString(),
      venueCategory: json['venueCategory']?.toString(),
      venueLogoUrl: json['venueLogoUrl']?.toString(),
      contactPhone: json['contactPhone']?.toString(),
    );
  }
}

class AdminVenueSummary {
  const AdminVenueSummary({
    required this.id,
    required this.name,
    required this.city,
    required this.state,
    required this.creditBalance,
    this.vipCreditBalance = 0,
    this.description,
    this.category,
    this.logoUrl,
    this.coverUrl,
    this.createdAt,
    this.publicacaoAutorizada = false,
    this.moderationHidden = false,
    this.visibleInPublicList = false,
    this.missingForProfile = const [],
  });

  final String id;
  final String name;
  final String city;
  final String state;
  final int creditBalance;
  final int vipCreditBalance;
  final String? description;
  final String? category;
  final String? logoUrl;
  final String? coverUrl;
  final DateTime? createdAt;
  final bool publicacaoAutorizada;
  final bool moderationHidden;
  final bool visibleInPublicList;
  final List<String> missingForProfile;

  bool get isListedForGuests =>
      publicacaoAutorizada && !moderationHidden && missingForProfile.isEmpty;

  factory AdminVenueSummary.fromJson(Map<String, dynamic> json) {
    final missing = json['missingForProfile'];
    return AdminVenueSummary(
      id: asString(json['id']),
      name: asString(json['name']),
      city: asString(json['city']),
      state: asString(json['state']),
      creditBalance: asInt(json['creditBalance']),
      vipCreditBalance: asInt(json['vipCreditBalance']),
      description: json['description']?.toString(),
      category: json['category']?.toString(),
      logoUrl: json['logoUrl']?.toString(),
      coverUrl: json['coverUrl']?.toString(),
      createdAt: asDateTime(json['createdAt']),
      publicacaoAutorizada: asBool(json['publicacaoAutorizada']),
      moderationHidden: asBool(json['moderationHidden']),
      visibleInPublicList: asBool(json['visibleInPublicList']),
      missingForProfile: missing is List
          ? missing.map((item) => item.toString()).toList()
          : const [],
    );
  }
}

class AdminAccountDetail {
  const AdminAccountDetail({
    required this.id,
    required this.name,
    required this.email,
    required this.role,
    required this.state,
    required this.city,
    required this.createdAt,
    required this.updatedAt,
    this.avatarUrl,
    this.venue,
    this.venues = const [],
    this.pendingDeletion,
    this.ageBand,
  });

  final String id;
  final String name;
  final String email;
  final String role;
  final String state;
  final String city;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final String? avatarUrl;
  final String? ageBand;
  final AdminVenueSummary? venue;
  final List<AdminVenueSummary> venues;
  final AdminPendingDeletion? pendingDeletion;

  List<AdminVenueSummary> get managedVenues {
    if (venues.isNotEmpty) return venues;
    if (venue != null) return [venue!];
    return const [];
  }

  factory AdminAccountDetail.fromJson(Map<String, dynamic> json) {
    final venueJson = json['venue'];
    final venuesJson = json['venues'];
    return AdminAccountDetail(
      id: asString(json['id']),
      name: asString(json['name']),
      email: asString(json['email']),
      role: asString(json['role']),
      state: asString(json['state']),
      city: asString(json['city']),
      createdAt: asDateTime(json['createdAt']),
      updatedAt: asDateTime(json['updatedAt']),
      avatarUrl: json['avatarUrl']?.toString(),
      ageBand: json['ageBand']?.toString(),
      venue: venueJson is Map
          ? AdminVenueSummary.fromJson(Map<String, dynamic>.from(venueJson))
          : null,
      venues: venuesJson is List
          ? venuesJson
                .whereType<Map>()
                .map(
                  (row) => AdminVenueSummary.fromJson(
                    Map<String, dynamic>.from(row),
                  ),
                )
                .toList()
          : const [],
      pendingDeletion: json['pendingDeletion'] is Map
          ? AdminPendingDeletion.fromJson(
              Map<String, dynamic>.from(json['pendingDeletion'] as Map),
            )
          : null,
    );
  }
}
