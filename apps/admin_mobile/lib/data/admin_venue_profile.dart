import 'json_util.dart';

class AdminVenuePhoto {
  const AdminVenuePhoto({
    required this.id,
    required this.url,
    required this.kind,
    required this.mediaType,
  });

  final String id;
  final String url;
  final String kind;
  final String mediaType;

  factory AdminVenuePhoto.fromJson(Map<String, dynamic> json) {
    return AdminVenuePhoto(
      id: asString(json['id']),
      url: asString(json['url']),
      kind: asString(json['kind']),
      mediaType: asString(json['mediaType']),
    );
  }
}

class AdminVenueProfile {
  const AdminVenueProfile({
    required this.id,
    required this.name,
    required this.city,
    required this.state,
    required this.contacts,
    required this.hoursJson,
    required this.photos,
    required this.missingForProfile,
    this.logoUrl,
    this.coverUrl,
    this.menuUrl,
    this.category,
    this.profileKind,
    this.standardProfileStatus,
  });

  final String id;
  final String name;
  final String city;
  final String state;
  final String? logoUrl;
  final String? coverUrl;
  final String? menuUrl;
  final String? category;
  final String? profileKind;
  final String? standardProfileStatus;
  final Map<String, dynamic> contacts;
  final Map<String, dynamic> hoursJson;
  final List<AdminVenuePhoto> photos;
  final List<String> missingForProfile;

  String contact(String key) => contacts[key]?.toString() ?? '';

  factory AdminVenueProfile.fromJson(Map<String, dynamic> json) {
    final photos = json['photos'];
    final missing = json['missingForProfile'];
    return AdminVenueProfile(
      id: asString(json['id']),
      name: asString(json['name']),
      city: asString(json['city']),
      state: asString(json['state']),
      logoUrl: json['logoUrl']?.toString(),
      coverUrl: json['coverUrl']?.toString(),
      menuUrl: json['menuUrl']?.toString(),
      category: json['category']?.toString(),
      profileKind: json['profileKind']?.toString(),
      standardProfileStatus: json['standardProfileStatus']?.toString(),
      contacts: asMap(json['contacts']),
      hoursJson: asMap(json['hoursJson']),
      photos: photos is List
          ? [
              for (final item in photos)
                if (item is Map)
                  AdminVenuePhoto.fromJson(Map<String, dynamic>.from(item)),
            ]
          : const [],
      missingForProfile: missing is List
          ? [for (final item in missing) item.toString()]
          : const [],
    );
  }
}
