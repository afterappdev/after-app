/// Arte de publicação / promoção do dia (mesmo formato vertical de Stories).
abstract final class PublicationImage {
  static const recommendedWidthPx = 1080;
  static const recommendedHeightPx = 1920;
  static const aspectRatio = 9 / 16;

  static const uploadFormatHint = 'PNG, JPG ou JPEG • Máx. 10MB';
  static const uploadSizeHint =
      'Use 1080×1920 px (proporção 9:16, vertical)';

  /// Miniatura 9:16 na lista de promos do perfil do local.
  static const thumbWidth = 45.0;
  static const thumbHeight = 80.0;
}