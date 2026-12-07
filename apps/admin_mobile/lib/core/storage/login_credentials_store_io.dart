import 'login_credentials_store.dart';
import 'secure_login_credentials_store.dart';

LoginCredentialsStore createPlatformLoginCredentialsStore() =>
    SecureLoginCredentialsStore();
