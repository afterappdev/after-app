import 'package:after_admin/features/accounts/admin_publication_gate.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('cortesia confirma sem olhar o saldo', () {
    expect(
      publicationConfirmAllowed(
        choice: PublicationCreditChoice.courtesy,
        balance: 0,
        cost: 2,
        pushReady: true,
      ),
      isTrue,
    );
  });

  test('débito bloqueia saldo insuficiente e libera saldo suficiente', () {
    expect(
      publicationConfirmAllowed(
        choice: PublicationCreditChoice.venue,
        balance: 1,
        cost: 2,
        pushReady: true,
      ),
      isFalse,
    );
    expect(
      publicationConfirmAllowed(
        choice: PublicationCreditChoice.venue,
        balance: 2,
        cost: 2,
        pushReady: true,
      ),
      isTrue,
    );
  });

  test('push incompleto bloqueia a confirmação', () {
    expect(
      publicationConfirmAllowed(
        choice: PublicationCreditChoice.courtesy,
        balance: 5,
        cost: 1,
        pushReady: false,
      ),
      isFalse,
    );
  });
}
