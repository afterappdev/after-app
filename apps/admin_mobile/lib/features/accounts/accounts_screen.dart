import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/router/admin_navigation.dart';
import '../../core/theme/admin_theme.dart';
import '../../core/widgets/admin_layout.dart';
import '../../core/widgets/status_body.dart';
import '../../data/admin_city_scope.dart';
import 'accounts_controller.dart';
import 'accounts_overview.dart';
import 'standard_profiles_screen.dart';
import 'venue_claims_screen.dart';
import 'credit_grant_screen.dart';
import 'credit_grants_history_screen.dart';

class AccountsScreen extends StatefulWidget {
  const AccountsScreen({super.key});

  @override
  State<AccountsScreen> createState() => _AccountsScreenState();
}

class _AccountsScreenState extends State<AccountsScreen> {
  final _search = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final c = context.read<AccountsController>();
      await c.loadCityOptions();
      await c.load();
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<AccountsController>();
    final isUsers = controller.role != 'VENUE';
    final isVenue = controller.role == 'VENUE';

    return AdminScrollPage(
      title: 'Contas',
      subtitle: 'Usuários e estabelecimentos cadastrados',
      onRefresh: () async {
        await controller.loadCityOptions();
        await controller.load();
      },
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                OutlinedButton.icon(
                  onPressed: () => pushAdminPage(
                    context,
                    location: '/contas/perfis-padrao',
                    builder: (_) => const StandardProfilesScreen(),
                  ),
                  icon: const Icon(Icons.storefront_outlined),
                  label: const Text('Perfis padrão'),
                ),
                OutlinedButton.icon(
                  onPressed: () => pushAdminPage(
                    context,
                    location: '/contas/reivindicacoes',
                    builder: (_) => const VenueClaimsScreen(),
                  ),
                  icon: const Icon(Icons.assignment_outlined),
                  label: const Text('Reivindicações'),
                ),
                if (isVenue) ...[
                  FilledButton.icon(
                    onPressed: () => pushAdminPage(
                      context,
                      location: '/contas/conceder-creditos',
                      builder: (_) => const CreditGrantScreen(),
                    ),
                    icon: const Icon(Icons.card_giftcard_outlined),
                    label: const Text('Conceder créditos'),
                  ),
                  OutlinedButton.icon(
                    onPressed: () => pushAdminPage(
                      context,
                      location: '/contas/historico-concessoes',
                      builder: (_) => const CreditGrantsHistoryScreen(),
                    ),
                    icon: const Icon(Icons.history),
                    label: const Text('Histórico de concessões'),
                  ),
                ],
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: AccountsRoleTabs(
              usersSelected: isUsers,
              venuesSelected: isVenue,
              onUsers: () => controller.setRoleTab('USER'),
              onVenues: () => controller.setRoleTab('VENUE'),
            ),
          ),
          const SizedBox(height: 16),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: _CityFilter(controller: controller),
          ),
          const SizedBox(height: 12),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: AccountsDistributionCards(
              loading: controller.loadingStats,
              isUsers: isUsers,
              selectedCity: controller.selectedCity,
              stats: controller.stats,
            ),
          ),
          const SizedBox(height: 12),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: TextField(
              controller: _search,
              onChanged: controller.setQuery,
              decoration: InputDecoration(
                hintText: isVenue
                    ? 'Buscar por nome do local...'
                    : 'Buscar por nome, e-mail ou cidade...',
                prefixIcon: const Icon(Icons.search),
              ),
            ),
          ),
          const SizedBox(height: 8),
          _list(context, controller),
        ],
      ),
    );
  }

  Widget _list(BuildContext context, AccountsController controller) {
    final items = controller.items;
    final wide = MediaQuery.sizeOf(context).width >= 900;
    if (controller.loading && items.isEmpty) {
      return const StatusBody.loading(message: 'Carregando contas...');
    }
    if (controller.error != null && items.isEmpty) {
      return StatusBody.error(message: controller.error!, onRetry: controller.load);
    }
    if (items.isEmpty) {
      return const StatusBody.empty(
        title: 'Nenhuma conta',
        message: 'Não encontramos contas com esses filtros.',
      );
    }
    final isVenue = controller.role == 'VENUE';
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 0),
      child: Column(
        children: [
          if (wide)
            isVenue
                ? AccountsVenueTable(accounts: items, controller: controller)
                : AccountsUserTable(
                    accounts: items,
                    isVenue: false,
                    controller: controller,
                  )
          else ...[
            if (isVenue) const AccountsVenuesSectionHeader(),
            for (final account in items) ...[
              isVenue
                  ? AccountsVenueMobileCard(
                      account: account,
                      controller: controller,
                    )
                  : AccountsMobileAccountCard(
                      account: account,
                      isVenue: false,
                      controller: controller,
                    ),
              const SizedBox(height: 10),
            ],
          ],
          if (controller.loadingMore)
            const Padding(
              padding: EdgeInsets.all(16),
              child: Center(child: CircularProgressIndicator()),
            ),
          AccountsPaginationBar(
            controller: controller,
            noun: isVenue ? 'estabelecimentos' : 'usuários',
          ),
        ],
      ),
    );
  }
}

class _CityFilter extends StatelessWidget {
  const _CityFilter({required this.controller});
  final AccountsController controller;

  @override
  Widget build(BuildContext context) {
    final options = controller.cityOptions;
    final selectedKey = controller.selectedCity?.key;
    return AdminCard(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
      child: Row(
        children: [
          const Icon(Icons.location_on_outlined, color: AdminTheme.purple, size: 22),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              controller.loadingCities ? 'Carregando cidades...' : 'Filtrar por cidade',
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
          DropdownButtonHideUnderline(
            child: DropdownButton<String?>(
              value: selectedKey,
              hint: const Text('Todas'),
              items: [
                const DropdownMenuItem<String?>(value: null, child: Text('Todas')),
                for (final scope in options)
                  DropdownMenuItem(
                    value: scope.key,
                    child: Text(scope.label),
                  ),
              ],
              onChanged: controller.loadingCities
                  ? null
                  : (key) => controller.setCityScope(AdminCityScope.fromKey(key)),
            ),
          ),
        ],
      ),
    );
  }
}
