import 'dart:async';
import 'dart:js_interop';
import 'dart:typed_data';

import 'package:web/web.dart' as web;

import '../../core/network/upload_mime.dart';
import 'picked_upload.dart';

/// Reads the chosen file with [web.Blob.arrayBuffer].
///
/// Reloading the blob URL through XFile.readAsBytes throws in this web build.
Future<PickedUpload?> pickVenueImage() {
  final input = web.document.createElement('input') as web.HTMLInputElement
    ..type = 'file'
    ..accept =
        'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif';
  final selected = Completer<web.File?>();

  void finish(web.File? file) {
    if (!selected.isCompleted) selected.complete(file);
  }

  input.addEventListener(
    'change',
    ((web.Event _) {
      final files = input.files;
      finish(files == null || files.length == 0 ? null : files.item(0));
    }).toJS,
  );
  input.addEventListener('cancel', ((web.Event _) => finish(null)).toJS);

  final body = web.document.querySelector('body');
  body?.appendChild(input);
  input.click();

  return selected.future.then((file) async {
    input.remove();
    if (file == null) return null;
    final bytes = await _readFile(file);
    final name = file.name.trim().isEmpty ? 'imagem.jpg' : file.name;
    return PickedUpload(
      bytes: bytes,
      filename: name,
      mimeType: uploadContentType(name, file.type),
    );
  });
}

Future<Uint8List> _readFile(web.File file) async {
  final buffer = await file.arrayBuffer().toDart;
  return buffer.toDart.asUint8List();
}
