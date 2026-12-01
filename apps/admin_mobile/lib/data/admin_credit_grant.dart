import 'json_util.dart';
import 'paginated.dart';

class AdminCreditGrantVenueOption {
  const AdminCreditGrantVenueOption({
    required this.venueId,
    required this.venueName,
    required this.city,
    required this.state,
    required this.balance,
    required this.vipBalance,
    this.documentType,
    this.documentDigits,
  });

  final String venueId;
  final String venueName;
  final String city;
  final String state;
  final int balance;
  final int vipBalance;
  final String? documentType;
  final String? documentDigits;

  factory AdminCreditGrantVenueOption.fromJson(Map<String, dynamic> json) {
    return AdminCreditGrantVenueOption(
      venueId: asString(json['venueId']),
      venueName: asString(json['venueName']),
      city: asString(json['city']),
      state: asString(json['state']),
      balance: asInt(json['balance']),
      vipBalance: asInt(json['vipBalance']),
      documentType: json['documentType']?.toString(),
      documentDigits: json['documentDigits']?.toString(),
    );
  }
}

class AdminCreditGrantRecord {
  const AdminCreditGrantRecord({
    required this.id,
    required this.venueId,
    required this.venueName,
    required this.venueCity,
    required this.venueState,
    required this.adminName,
    required this.adminEmail,
    required this.commonCredits,
    required this.vipCredits,
    required this.reason,
    required this.balanceBefore,
    required this.balanceAfter,
    required this.vipBalanceBefore,
    required this.vipBalanceAfter,
    required this.createdAt,
    this.replayed = false,
  });

  final String id;
  final String venueId;
  final String venueName;
  final String venueCity;
  final String venueState;
  final String adminName;
  final String adminEmail;
  final int commonCredits;
  final int vipCredits;
  final String reason;
  final int balanceBefore;
  final int balanceAfter;
  final int vipBalanceBefore;
  final int vipBalanceAfter;
  final DateTime? createdAt;
  final bool replayed;

  factory AdminCreditGrantRecord.fromJson(Map<String, dynamic> json) {
    return AdminCreditGrantRecord(
      id: asString(json['id']),
      venueId: asString(json['venueId']),
      venueName: asString(json['venueName']),
      venueCity: asString(json['venueCity']),
      venueState: asString(json['venueState']),
      adminName: asString(json['adminName']),
      adminEmail: asString(json['adminEmail']),
      commonCredits: asInt(json['commonCredits']),
      vipCredits: asInt(json['vipCredits']),
      reason: asString(json['reason']),
      balanceBefore: asInt(json['balanceBefore']),
      balanceAfter: asInt(json['balanceAfter']),
      vipBalanceBefore: asInt(json['vipBalanceBefore']),
      vipBalanceAfter: asInt(json['vipBalanceAfter']),
      createdAt: asDateTime(json['createdAt']),
      replayed: json['replayed'] == true,
    );
  }
}

class AdminCreditGrantHistory {
  const AdminCreditGrantHistory({
    required this.page,
    required this.totalCommonCredits,
    required this.totalVipCredits,
  });

  final Paginated<AdminCreditGrantRecord> page;
  final int totalCommonCredits;
  final int totalVipCredits;
}