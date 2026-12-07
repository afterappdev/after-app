import 'package:after_admin/core/network/upload_mime.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('usa o tipo do navegador quando já é imagem ou vídeo', () {
    expect(uploadContentType('foto.bin', 'image/png; charset=binary'), 'image/png');
    expect(uploadContentType('clip', 'video/mp4'), 'video/mp4');
  });

  test('infere pela extensão quando o navegador manda octet-stream', () {
    expect(
      uploadContentType('Capa.PNG', 'application/octet-stream'),
      'image/png',
    );
    expect(uploadContentType('logo.jpg', null), 'image/jpeg');
    expect(uploadContentType('logo.jpeg', ''), 'image/jpeg');
    expect(uploadContentType('foto.webp', null), 'image/webp');
  });

  test('não inventa tipo para extensão desconhecida', () {
    expect(uploadContentType('notas.txt', 'application/octet-stream'), isNull);
    expect(uploadContentType('sem-extensao', null), isNull);
  });
}
