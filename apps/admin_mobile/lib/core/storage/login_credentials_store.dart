class SavedLoginCredentials {
  const SavedLoginCredentials({
    required this.email,
    required this.password,
  });

  final String email;
  final String password;
}

abstract class LoginCredentialsStore {
  Future<SavedLoginCredentials?> read();
  Future<void> save(SavedLoginCredentials credentials);
  Future<void> clear();
}
