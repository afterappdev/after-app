import 'package:intl/intl.dart';

final NumberFormat _brl = NumberFormat.currency(
  locale: 'pt_BR',
  symbol: r'R$',
  decimalDigits: 2,
);

final DateFormat _date = DateFormat('dd/MM/yyyy', 'pt_BR');
final DateFormat _dateTime = DateFormat('dd/MM/yyyy HH:mm', 'pt_BR');

String formatBrl(num value) => _brl.format(value);

String formatDate(DateTime? value) {
  if (value == null) return '—';
  return _date.format(value.toLocal());
}

String formatDateTime(DateTime? value) {
  if (value == null) return '—';
  return _dateTime.format(value.toLocal());
}

String formatCount(num value) {
  return NumberFormat.decimalPattern('pt_BR').format(value);
}

String providerLabel(String? provider) {
  switch ((provider ?? '').trim().toLowerCase()) {
    case 'google_play':
      return 'Google Play';
    case 'app_store':
    case 'apple_app_store':
      return 'Apple';
    case 'pix':
      return 'PIX';
    case 'card':
      return 'Cartão de crédito';
    default:
      return provider?.trim().isNotEmpty == true ? provider!.trim() : '—';
  }
}

String ageBandLabel(String? key) {
  switch ((key ?? '').trim().toUpperCase()) {
    case 'AGE_0_18':
      return '0 – 18';
    case 'AGE_19_35':
      return '19 – 35';
    case 'AGE_36_50':
      return '36 – 50';
    case 'AGE_OVER_50':
      return '50+';
    case 'UNKNOWN':
      return 'Não informado';
    default:
      final trimmed = key?.trim();
      return trimmed != null && trimmed.isNotEmpty ? trimmed : 'Não informado';
  }
}

String roleLabel(String? role) {
  switch ((role ?? '').trim().toUpperCase()) {
    case 'USER':
      return 'Usuário';
    case 'VENUE':
      return 'Estabelecimento';
    case 'ADMIN':
      return 'Administrador';
    default:
      return role?.trim().isNotEmpty == true ? role!.trim() : '—';
  }
}

const _monthNames = <String>[
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

String monthAbbrevFromYearMonth(String yearMonth) {
  final parts = yearMonth.split('-');
  if (parts.length < 2) return yearMonth;
  final month = int.tryParse(parts[1]) ?? 0;
  if (month < 1 || month > 12) return yearMonth;
  return _monthNames[month - 1];
}

/// API store-metrics `lastDataDate` (YYYY-MM-DD).
String formatIsoDateYmd(String? ymd) {
  final raw = ymd?.trim();
  if (raw == null || raw.isEmpty) return '—';
  final parts = raw.split('-');
  if (parts.length < 3) return raw;
  final year = parts[0];
  final month = int.tryParse(parts[1]) ?? 0;
  final day = parts[2];
  if (month < 1 || month > 12) return raw;
  return '$day ${_monthNames[month - 1]} $year';
}

/// Rótulo curto para filtros `YYYY-MM` (ex.: "Set/2026").
String yearMonthLabelPt(String yearMonth) {
  final parts = yearMonth.split('-');
  if (parts.length < 2) return yearMonth;
  final year = parts[0];
  final month = int.tryParse(parts[1]) ?? 0;
  if (month < 1 || month > 12) return yearMonth;
  return '${_monthNames[month - 1]}/$year';
}

String reportStatusLabel(String? status) {
  switch ((status ?? '').trim().toUpperCase()) {
    case 'PENDING':
      return 'Pendente';
    case 'REVIEWING':
      return 'Em análise';
    case 'RESOLVED':
      return 'Resolvida';
    case 'REJECTED':
      return 'Rejeitada';
    default:
      return status?.trim().isNotEmpty == true ? status!.trim() : '—';
  }
}

String reportTargetLabel(String? type) {
  switch ((type ?? '').trim().toUpperCase()) {
    case 'VENUE':
      return 'Estabelecimento';
    case 'BANNER':
      return 'Promoção';
    case 'PHOTO':
      return 'Foto';
    case 'VIDEO':
      return 'Vídeo';
    case 'REVIEW':
      return 'Avaliação';
    default:
      return type?.trim().isNotEmpty == true ? type!.trim() : '—';
  }
}

String reportReasonLabel(String? reason) {
  switch ((reason ?? '').trim().toUpperCase()) {
    case 'INAPPROPRIATE':
      return 'Conteúdo impróprio ou ofensivo';
    case 'SPAM':
      return 'Spam';
    case 'MISLEADING':
      return 'Informação falsa ou enganosa';
    case 'VIOLENCE':
      return 'Violência ou conteúdo perigoso';
    case 'SEXUAL':
      return 'Conteúdo sexual ou impróprio';
    case 'HATE':
      return 'Discurso de ódio ou assédio';
    case 'COPYRIGHT':
      return 'Violação de direitos autorais';
    case 'OTHER':
      return 'Outro';
    default:
      return reason?.trim().isNotEmpty == true ? reason!.trim() : '—';
  }
}

String saleHistoryLabel(
  String? status, {
  bool partialReview = false,
  bool refundReview = false,
}) {
  if ((status ?? '').trim().toUpperCase() == 'REFUNDED') return 'Reembolsada';
  if (partialReview) return 'Reembolso parcial — revisão necessária';
  if (refundReview) return 'Reembolso — verificação necessária';
  return statusLabel(status);
}

String statusLabel(String? status) {
  switch ((status ?? '').trim().toUpperCase()) {
    case 'PAID':
      return 'Pago';
    case 'PENDING':
      return 'Pendente';
    case 'FAILED':
      return 'Falhou';
    case 'CANCELLED':
      return 'Cancelado';
    case 'REFUNDED':
      return 'Reembolsada';
    default:
      return status?.trim().isNotEmpty == true ? status!.trim() : '—';
  }
}
