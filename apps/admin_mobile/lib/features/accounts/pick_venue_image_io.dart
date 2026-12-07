import 'package:file_selector/file_selector.dart';

import '../../core/network/upload_mime.dart';
import 'picked_upload.dart';

Future<PickedUpload?> pickVenueImage() async {
  const group = XTypeGroup(
    label: 'imagens',
    extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'],
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  );
  final file = await openFile(acceptedTypeGroups: const [group]);
  if (file == null) return null;
  final bytes = await file.readAsBytes();
  final name = file.name.trim().isEmpty ? 'imagem.jpg' : file.name;
  return PickedUpload(
    bytes: bytes,
    filename: name,
    mimeType: uploadContentType(name, file.mimeType),
  );
}
