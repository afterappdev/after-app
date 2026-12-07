import 'login_credentials_store.dart';
import 'login_credentials_store_io.dart'
    if (dart.library.html) 'login_credentials_store_web.dart' as platform;

LoginCredentialsStore createLoginCredentialsStore() =>
    platform.createPlatformLoginCredentialsStore();
