/// Content type sent with POST /uploads.
///
/// The browser often reports an empty type or `application/octet-stream`.
/// The API rejects that, so the filename extension decides the type.
String? uploadContentType(String filename, String? mimeType) {
  final raw = mimeType?.split(';').first.trim().toLowerCase() ?? '';
  if (raw.startsWith('image/') || raw.startsWith('video/')) return raw;
  final dot = filename.lastIndexOf('.');
  final ext = dot >= 0 ? filename.substring(dot + 1).toLowerCase() : '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'heic':
    case 'heif':
      return 'image/heic';
    case 'bmp':
      return 'image/bmp';
    case 'avif':
      return 'image/avif';
    case 'mp4':
    case 'm4v':
      return 'video/mp4';
    case 'webm':
      return 'video/webm';
    case 'mov':
      return 'video/quicktime';
    default:
      return null;
  }
}
