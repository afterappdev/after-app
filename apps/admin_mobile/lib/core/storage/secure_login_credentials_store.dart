import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'login_credentials_store.dart';

class SecureLoginCredentialsStore implements LoginCredentialsStore {
  SecureLoginCredentialsStore({FlutterSecureStorage? storage})
    : _storage = storage ?? const FlutterSecureStorage();

  static const _rememberKey = 'after_admin.remember_login';
  static const _emailKey = 'after_admin.saved_email';
  static const _passwordKey = 'after_admin.saved_password';

  final FlutterSecureStorage _storage;

  @override
  Future<SavedLoginCredentials?> read() async {
    final remember = await _storage.read(key: _rememberKey);
    if (remember != '1') return null;
    final email = await _storage.read(key: _emailKey);
    final password = await _storage.read(key: _passwordKey);
    if (email == null ||
        password == null ||
        email.isEmpty ||
        password.isEmpty) {
      return null;
    }
    return SavedLoginCredentials(email: email, password: password);
  }

  @override
  Future<void> save(SavedLoginCredentials credentials) async {
    await _storage.write(key: _rememberKey, value: '1');
    await _storage.write(key: _emailKey, value: credentials.email);
    await _storage.write(key: _passwordKey, value: credentials.password);
  }

  @override
  Future<void> clear() async {
    await _storage.delete(key: _rememberKey);
    await _storage.delete(key: _emailKey);
    await _storage.delete(key: _passwordKey);
  }
}
