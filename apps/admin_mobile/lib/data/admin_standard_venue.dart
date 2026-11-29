import 'json_util.dart';

class AdminStandardVenue {
  const AdminStandardVenue({
    required this.id,
    required this.name,
    required this.city,
    required this.state,
    required this.standardProfileStatus,
    this.lat,
    this.lng,
    this.geoPending = false,
    this.hoursWeekGaps = const [],
    this.address,
  });

  final String id;
  final String name;
  final String city;
  final String state;
  final String? standardProfileStatus;
  final double? lat;
  final double? lng;
  final bool geoPending;
  final List<String> hoursWeekGaps;
  final String? address;

  factory AdminStandardVenue.fromJson(Map<String, dynamic> json) {
    final contacts = asMap(json['contacts']);
    return AdminStandardVenue(
      id: asString(json['id']),
      name: asString(json['name']),
      city: asString(json['city']),
      state: asString(json['state']),
      standardProfileStatus: json['standardProfileStatus']?.toString(),
      lat: (json['lat'] as num?)?.toDouble(),
      lng: (json['lng'] as num?)?.toDouble(),
      geoPending: json['geoPending'] == true,
      hoursWeekGaps: (json['hoursWeekGaps'] as List<dynamic>? ?? [])
          .map((e) => e.toString())
          .toList(),
      address: contacts['address']?.toString(),
    );
  }
}

class AdminVenueProfile {
  const AdminVenueProfile({
    required this.id,
    required this.name,
    required this.city,
    required this.state,
    this.lat,
    this.lng,
    this.contacts = const {},
    this.hoursJson = const {},
    this.geoPending = false,
    this.hoursWeekGaps = const [],
    this.geoGeocodeFailed = false,
  });

  final String id;
  final String name;
  final String city;
  final String state;
  final double? lat;
  final double? lng;
  final Map<String, dynamic> contacts;
  final Map<String, dynamic> hoursJson;
  final bool geoPending;
  final bool geoGeocodeFailed;
  final List<String> hoursWeekGaps;

  factory AdminVenueProfile.fromJson(Map<String, dynamic> json) {
    return AdminVenueProfile(
      id: asString(json['id']),
      name: asString(json['name']),
      city: asString(json['city']),
      state: asString(json['state']),
      lat: (json['lat'] as num?)?.toDouble(),
      lng: (json['lng'] as num?)?.toDouble(),
      contacts: asMap(json['contacts']),
      hoursJson: asMap(json['hoursJson']),
      geoPending: json['geoPending'] == true,
      geoGeocodeFailed: json['geoGeocodeFailed'] == true,
      hoursWeekGaps: (json['hoursWeekGaps'] as List<dynamic>? ?? [])
          .map((e) => e.toString())
          .toList(),
    );
  }
}
