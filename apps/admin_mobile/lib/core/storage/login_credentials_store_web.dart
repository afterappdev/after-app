import 'package:web/web.dart';

import 'login_credentials_store.dart';

class WebLoginCredentialsStore implements LoginCredentialsStore {
  static const _rememberKey = 'after_admin.remember_login';
  static const _emailKey = 'after_admin.saved_email';
  static const _passwordKey = 'after_admin.saved_password';

  @override
  Future<SavedLoginCredentials?> read() async {
    if (window.localStorage.getItem(_rememberKey) != '1') return null;
    final email = window.localStorage.getItem(_emailKey);
    final password = window.localStorage.getItem(_passwordKey);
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
    window.localStorage.setItem(_rememberKey, '1');
    window.localStorage.setItem(_emailKey, credentials.email);
    window.localStorage.setItem(_passwordKey, credentials.password);
  }

  @override
  Future<void> clear() async {
    window.localStorage.removeItem(_rememberKey);
    window.localStorage.removeItem(_emailKey);
    window.localStorage.removeItem(_passwordKey);
  }
}

LoginCredentialsStore createPlatformLoginCredentialsStore() =>
    WebLoginCredentialsStore();
