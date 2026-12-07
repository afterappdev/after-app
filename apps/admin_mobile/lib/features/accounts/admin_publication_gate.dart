enum PublicationCreditChoice { courtesy, venue }

/// Confirmação só segue se o custo existe e, no débito, o saldo cobre.
bool publicationConfirmAllowed({
  required PublicationCreditChoice choice,
  required int balance,
  required int cost,
  required bool pushReady,
}) {
  if (cost < 1 || !pushReady) return false;
  if (choice == PublicationCreditChoice.courtesy) return true;
  return balance >= cost;
}

int publicationCreditCost(int days) => days < 0 ? 0 : days;
