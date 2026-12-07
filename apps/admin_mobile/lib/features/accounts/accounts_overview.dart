import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/config/api_config.dart';
import '../../core/formatters/admin_formatters.dart';
import '../../core/theme/admin_theme.dart';
import '../../core/widgets/admin_layout.dart';
import '../../core/widgets/status_body.dart';
import '../../data/admin_account.dart';
import '../../data/admin_accounts_stats.dart';
import '../../data/admin_city_scope.dart';
import '../../core/router/admin_navigation.dart';
import 'account_detail_screen.dart';
import 'accounts_controller.dart';
import 'admin_venue_categories.dart';
import 'venue_profile_screen.dart';

Future<void> openAdminAccount(
  BuildContext context,
  AdminAccount account,
  AccountsController controller,
) async {
  final deleted = await pushAdminPage<bool>(
    context,
    location: '/contas/${Uri.encodeComponent(account.id)}',
    builder: (_) => AccountDetailScreen(id: account.id),
  );
  if (!context.mounted) return;
  if (deleted == true) {
    await controller.accountDeleted(account.id);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Conta excluída com sucesso')),
    );
  }
}

class _AccountsUserTableColumns {
  static const rowPadding = 14.0;
  static const rowInset = rowPadding * 2;
  static const user = 196.0;
  static const email = 248.0;
  static const ageBand = 112.0;
  static const city = 184.0;
  static const created = 104.0;
  static const status = 80.0;
  static const actions = 44.0;

  static double get dataBaseWidth =>
      user + email + ageBand + city + created + status + actions;

  static double get scrollBaseWidth => dataBaseWidth + rowInset;

  static double tableWidth(double viewport) {
    return math.max(viewport, scrollBaseWidth);
  }

  static double emailWidth(double tableWidth) {
    return email + (tableWidth - rowInset - dataBaseWidth);
  }
}

class _AccountsVenueTableColumns {
  static const rowPadding = 14.0;
  static const rowInset = rowPadding * 2;
  static const venue = 200.0;
  static const category = 128.0;
  static const contact = 240.0;
  static const city = 184.0;
  static const created = 104.0;
  static const status = 80.0;
  static const actions = 88.0;

  static double get dataBaseWidth =>
      venue + category + contact + city + created + status + actions;

  static double get scrollBaseWidth => dataBaseWidth + rowInset;

  static double tableWidth(double viewport) {
    return math.max(viewport, scrollBaseWidth);
  }

  static double contactWidth(double tableWidth) {
    return contact + (tableWidth - rowInset - dataBaseWidth);
  }
}

const _ageBandOrder = [
  'AGE_0_18',
  'AGE_19_35',
  'AGE_36_50',
  'AGE_OVER_50',
];

Color venueCategoryColor(String? category) {
  final normalized = (category ?? '').toLowerCase();
  if (normalized.contains('restaur') || normalized.contains('churras')) {
    return AdminTheme.orange;
  }
  if (normalized.contains('balad') || normalized.contains('boate')) {
    return AdminTheme.purple;
  }
  if (normalized.contains('pub') ||
      normalized.contains('bar') ||
      normalized.contains('boteco')) {
    return AdminTheme.pink;
  }
  if (normalized.contains('event')) {
    return const Color(0xFFEAB308);
  }
  if (normalized.contains('cafet') || normalized.contains('padar')) {
    return AdminTheme.green;
  }
  return const Color(0xFF64748B);
}

Color ageBandAccent(String? key) {
  switch ((key ?? '').toUpperCase()) {
    case 'AGE_0_18':
      return const Color(0xFF3B82F6);
    case 'AGE_19_35':
      return AdminTheme.purple;
    case 'AGE_36_50':
      return AdminTheme.orange;
    case 'AGE_OVER_50':
      return AdminTheme.pink;
    default:
      return AdminTheme.textSecondary;
  }
}

String ageBandCardTitle(String key) {
  switch (key.toUpperCase()) {
    case 'AGE_0_18':
      return '0-18 anos';
    case 'AGE_19_35':
      return '19-35 anos';
    case 'AGE_36_50':
      return '36-50 anos';
    case 'AGE_OVER_50':
      return '50+ anos';
    default:
      return ageBandLabel(key);
  }
}

class AccountsRoleTabs extends StatelessWidget {
  const AccountsRoleTabs({
    super.key,
    required this.usersSelected,
    required this.venuesSelected,
    required this.onVenues,
    required this.onUsers,
  });

  final bool usersSelected;
  final bool venuesSelected;
  final VoidCallback onUsers;
  final VoidCallback onVenues;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: _RoleChoiceButton(
            label: 'Usuários',
            icon: Icons.person_outline,
            selected: usersSelected,
            color: AdminTheme.orange,
            onTap: onUsers,
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: _RoleChoiceButton(
            label: 'Estabelecimentos',
            icon: Icons.storefront_outlined,
            selected: venuesSelected,
            color: AdminTheme.purple,
            onTap: onVenues,
          ),
        ),
      ],
    );
  }
}

class _RoleChoiceButton extends StatelessWidget {
  const _RoleChoiceButton({
    required this.label,
    required this.icon,
    required this.selected,
    required this.color,
    required this.onTap,
  });

  final String label;
  final IconData icon;
  final bool selected;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final fg = selected ? Colors.white : color;
    final bg = selected ? color : color.withValues(alpha: 0.12);
    return FilledButton.icon(
      onPressed: onTap,
      icon: Icon(icon, size: 20, color: fg),
      label: Text(
        label,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: fg),
      ),
      style: FilledButton.styleFrom(
        backgroundColor: bg,
        foregroundColor: fg,
        elevation: 0,
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: selected
              ? BorderSide.none
              : BorderSide(color: color.withValues(alpha: 0.35)),
        ),
      ),
    );
  }
}

class AccountsDistributionCards extends StatelessWidget {
  const AccountsDistributionCards({
    super.key,
    required this.loading,
    required this.isUsers,
    required this.selectedCity,
    required this.stats,
  });

  final bool loading;
  final bool isUsers;
  final AdminCityScope? selectedCity;
  final AdminAccountsStats? stats;

  @override
  Widget build(BuildContext context) {
    if (loading && stats == null) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 24),
        child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
      );
    }
    if (stats == null) {
      return AdminUnavailablePanel(
        title: isUsers ? 'Usuários por faixa etária' : 'Locais por categoria',
        message: 'Não foi possível carregar os agregados.',
      );
    }

    final scope = stats!.cityScope;
    final cityLabel = selectedCity?.label;
    if (isUsers) {
      final buckets = _ageBandBuckets(
        scope?.usersByAgeBand ?? stats!.usersByAgeBand,
      );
      final total = selectedCity != null && scope != null
          ? scope.users
          : stats!.totals.users;
      final title = cityLabel != null
          ? 'Usuários por faixa etária – $cityLabel'
          : 'Usuários por faixa etária';
      return _DistributionBlock(
        title: title,
        totalLabel: cityLabel != null
            ? 'Total de usuários na cidade'
            : 'Total de usuários',
        total: total,
        children: _AgeBandGrid(buckets: buckets, total: total),
      );
    }

    final buckets = (scope?.venuesByCategory ?? stats!.venuesByCategory)
        .take(6)
        .toList();
    final total = selectedCity != null && scope != null
        ? scope.venues
        : stats!.totals.venues;
    final title = cityLabel != null
        ? 'Estabelecimentos por categoria – $cityLabel'
        : 'Estabelecimentos por categoria';
    return _DistributionBlock(
      title: title,
      totalLabel: cityLabel != null
          ? 'Total de estabelecimentos na cidade'
          : 'Total de estabelecimentos',
      total: total,
      totalOnTitleRow: true,
      children: _CategoryGrid(buckets: buckets, total: total),
    );
  }

  static List<CountBucket> _ageBandBuckets(List<CountBucket> source) {
    final map = {for (final b in source) b.key.toUpperCase(): b.count};
    return [
      for (final key in _ageBandOrder)
        CountBucket(key: key, count: map[key] ?? 0),
    ];
  }
}

class _DistributionBlock extends StatelessWidget {
  const _DistributionBlock({
    required this.title,
    required this.totalLabel,
    required this.total,
    required this.children,
    this.totalOnTitleRow = false,
  });

  final String title;
  final String totalLabel;
  final int total;
  final Widget children;
  final bool totalOnTitleRow;

  @override
  Widget build(BuildContext context) {
    final totalLine = RichText(
      text: TextSpan(
        style: const TextStyle(fontSize: 13, color: AdminTheme.textSecondary),
        children: [
          TextSpan(text: '$totalLabel: '),
          TextSpan(
            text: formatCount(total),
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              color: AdminTheme.purple,
            ),
          ),
        ],
      ),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (totalOnTitleRow)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  title,
                  style: const TextStyle(
                    fontWeight: FontWeight.w800,
                    fontSize: 15,
                    color: AdminTheme.textPrimary,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              totalLine,
            ],
          )
        else ...[
          Text(
            title,
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 15,
              color: AdminTheme.textPrimary,
            ),
          ),
          const SizedBox(height: 8),
          totalLine,
        ],
        const SizedBox(height: 12),
        children,
      ],
    );
  }
}

class _AgeBandGrid extends StatelessWidget {
  const _AgeBandGrid({required this.buckets, required this.total});

  final List<CountBucket> buckets;
  final int total;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final wide = constraints.maxWidth >= 720;
        if (wide) {
          return Row(
            children: [
              for (var i = 0; i < buckets.length; i++) ...[
                if (i > 0) const SizedBox(width: 10),
                Expanded(
                  child: _StatMiniCard(
                    title: ageBandCardTitle(buckets[i].key),
                    count: buckets[i].count,
                    percent: total > 0 ? buckets[i].count / total : 0,
                    color: ageBandAccent(buckets[i].key),
                  ),
                ),
              ],
            ],
          );
        }
        return Column(
          children: [
            for (var i = 0; i < buckets.length; i += 2) ...[
              if (i > 0) const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: _StatMiniCard(
                      title: ageBandCardTitle(buckets[i].key),
                      count: buckets[i].count,
                      percent: total > 0 ? buckets[i].count / total : 0,
                      color: ageBandAccent(buckets[i].key),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: i + 1 < buckets.length
                        ? _StatMiniCard(
                            title: ageBandCardTitle(buckets[i + 1].key),
                            count: buckets[i + 1].count,
                            percent: total > 0 ? buckets[i + 1].count / total : 0,
                            color: ageBandAccent(buckets[i + 1].key),
                          )
                        : const SizedBox.shrink(),
                  ),
                ],
              ),
            ],
          ],
        );
      },
    );
  }
}

class _CategoryGrid extends StatelessWidget {
  const _CategoryGrid({required this.buckets, required this.total});

  final List<CountBucket> buckets;
  final int total;

  @override
  Widget build(BuildContext context) {
    if (buckets.isEmpty) {
      return const Text(
        'Sem categorias para exibir.',
        style: TextStyle(color: AdminTheme.muted, fontSize: 13),
      );
    }
    return LayoutBuilder(
      builder: (context, constraints) {
        final wide = constraints.maxWidth >= 720;
        final cards = [
          for (var i = 0; i < buckets.length; i++)
            _StatMiniCard(
              title: () {
                final label = presentCategoryLabel(buckets[i].key);
                return label.isEmpty ? buckets[i].key : label;
              }(),
              count: buckets[i].count,
              percent: total > 0 ? buckets[i].count / total : 0,
              color: venueCategoryColor(buckets[i].key),
              countNoun: 'estabelecimentos',
            ),
        ];
        if (wide) {
          return Column(
            children: [
              for (var i = 0; i < cards.length; i += 3) ...[
                if (i > 0) const SizedBox(height: 10),
                Row(
                  children: [
                    for (var j = i; j < i + 3 && j < cards.length; j++) ...[
                      if (j > i) const SizedBox(width: 10),
                      Expanded(child: cards[j]),
                    ],
                  ],
                ),
              ],
            ],
          );
        }
        return Column(
          children: [
            for (var i = 0; i < cards.length; i += 2) ...[
              if (i > 0) const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(child: cards[i]),
                  if (i + 1 < cards.length) ...[
                    const SizedBox(width: 10),
                    Expanded(child: cards[i + 1]),
                  ],
                ],
              ),
            ],
          ],
        );
      },
    );
  }
}

class _StatMiniCard extends StatelessWidget {
  const _StatMiniCard({
    required this.title,
    required this.count,
    required this.percent,
    required this.color,
    this.countNoun = 'usuários',
  });

  final String title;
  final int count;
  final double percent;
  final Color color;
  final String countNoun;

  @override
  Widget build(BuildContext context) {
    final pct = (percent * 100).round();
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(AdminTheme.radiusLg),
        border: Border.all(color: color.withValues(alpha: 0.18)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(
              fontWeight: FontWeight.w700,
              fontSize: 13,
              color: color,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            '$pct%',
            style: TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 28,
              height: 1,
              color: color,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            '${formatCount(count)} $countNoun',
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: AdminTheme.textSecondary,
            ),
          ),
        ],
      ),
    );
  }

}

class AccountsPaginationBar extends StatelessWidget {
  const AccountsPaginationBar({
    super.key,
    required this.controller,
    required this.noun,
  });

  final AccountsController controller;
  final String noun;

  @override
  Widget build(BuildContext context) {
    final total = controller.totalItems;
    final page = controller.page;
    final limit = controller.pageLimit;
    if (total == 0) return const SizedBox.shrink();

    final from = (page - 1) * limit + 1;
    final to = page * limit > total ? total : page * limit;
    final pages = controller.totalPages;

    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final compact = constraints.maxWidth < 560;
          final pageButtons = _pageNumbers(page, pages);
          final controls = Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              _PageIcon(
                icon: Icons.chevron_left,
                enabled: page > 1,
                onTap: () => controller.goToPage(page - 1),
              ),
              for (final n in pageButtons) ...[
                const SizedBox(width: 4),
                _PageChip(
                  label: '$n',
                  selected: n == page,
                  onTap: () => controller.goToPage(n),
                ),
              ],
              const SizedBox(width: 4),
              _PageIcon(
                icon: Icons.chevron_right,
                enabled: page < pages,
                onTap: () => controller.goToPage(page + 1),
              ),
            ],
          );

          if (compact) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Mostrando $from a $to de ${formatCount(total)} $noun',
                  style: const TextStyle(fontSize: 12, color: AdminTheme.textSecondary),
                ),
                const SizedBox(height: 8),
                Align(alignment: Alignment.centerRight, child: controls),
              ],
            );
          }
          return Row(
            children: [
              Expanded(
                child: Text(
                  'Mostrando $from a $to de ${formatCount(total)} $noun',
                  style: const TextStyle(fontSize: 12, color: AdminTheme.textSecondary),
                ),
              ),
              controls,
            ],
          );
        },
      ),
    );
  }

  static List<int> _pageNumbers(int current, int totalPages) {
    if (totalPages <= 5) {
      return [for (var i = 1; i <= totalPages; i++) i];
    }
    var start = current - 2;
    if (start < 1) start = 1;
    var end = start + 4;
    if (end > totalPages) {
      end = totalPages;
      start = end - 4;
      if (start < 1) start = 1;
    }
    return [for (var i = start; i <= end; i++) i];
  }
}

class _PageChip extends StatelessWidget {
  const _PageChip({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        width: 32,
        height: 32,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: selected ? AdminTheme.purple : Colors.transparent,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(
            color: selected ? AdminTheme.purple : AdminTheme.border,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontWeight: FontWeight.w700,
            fontSize: 12,
            color: selected ? Colors.white : AdminTheme.textPrimary,
          ),
        ),
      ),
    );
  }
}

class _PageIcon extends StatelessWidget {
  const _PageIcon({
    required this.icon,
    required this.enabled,
    required this.onTap,
  });

  final IconData icon;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      visualDensity: VisualDensity.compact,
      onPressed: enabled ? onTap : null,
      icon: Icon(icon, size: 20),
    );
  }
}

class AccountsVenuesSectionHeader extends StatelessWidget {
  const AccountsVenuesSectionHeader({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        children: [
          const Text(
            'Estabelecimentos',
            style: TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 16,
              color: AdminTheme.textPrimary,
            ),
          ),
          const Spacer(),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              border: Border.all(color: AdminTheme.border),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'Ordenar',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: AdminTheme.textSecondary,
                  ),
                ),
                SizedBox(width: 4),
                Icon(Icons.expand_more, size: 18, color: AdminTheme.textSecondary),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class AccountsVenueTable extends StatelessWidget {
  const AccountsVenueTable({
    super.key,
    required this.accounts,
    required this.controller,
  });

  final List<AdminAccount> accounts;
  final AccountsController controller;

  @override
  Widget build(BuildContext context) {
    return AdminCard(
      padding: EdgeInsets.zero,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final tableW = _AccountsVenueTableColumns.tableWidth(constraints.maxWidth);
          final contactW = _AccountsVenueTableColumns.contactWidth(tableW);
          return SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: SizedBox(
              width: tableW,
              child: Column(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    decoration: const BoxDecoration(
                      border: Border(bottom: BorderSide(color: AdminTheme.border)),
                    ),
                    child: Row(
                      children: [
                        const SizedBox(
                          width: _AccountsVenueTableColumns.venue,
                          child: Text('Estabelecimento', style: AccountsUserTable._headerStyle),
                        ),
                        const SizedBox(
                          width: _AccountsVenueTableColumns.category,
                          child: Text('Categoria', style: AccountsUserTable._headerStyle),
                        ),
                        SizedBox(
                          width: contactW,
                          child: const Text('Contato', style: AccountsUserTable._headerStyle),
                        ),
                        const SizedBox(
                          width: _AccountsVenueTableColumns.city,
                          child: Text('Cidade', style: AccountsUserTable._headerStyle),
                        ),
                        const SizedBox(
                          width: _AccountsVenueTableColumns.created,
                          child: Text('Cadastro em', style: AccountsUserTable._headerStyle),
                        ),
                        const SizedBox(
                          width: _AccountsVenueTableColumns.status,
                          child: Text('Status', style: AccountsUserTable._headerStyle),
                        ),
                        const SizedBox(width: _AccountsVenueTableColumns.actions),
                      ],
                    ),
                  ),
                  for (var i = 0; i < accounts.length; i++) ...[
                    _VenueTableRow(
                      account: accounts[i],
                      controller: controller,
                      tableWidth: tableW,
                    ),
                    if (i != accounts.length - 1)
                      const Divider(height: 1, indent: 14, endIndent: 14),
                  ],
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _VenueTableRow extends StatelessWidget {
  const _VenueTableRow({
    required this.account,
    required this.controller,
    required this.tableWidth,
  });

  final AdminAccount account;
  final AccountsController controller;
  final double tableWidth;

  @override
  Widget build(BuildContext context) {
    final category = account.venueCategory?.trim();
    final categoryLabel = venueCategoryListLabel(category);
    final phone = account.contactPhone?.trim();
    final contactW = _AccountsVenueTableColumns.contactWidth(tableWidth);

    return InkWell(
      onTap: () => openAdminAccount(context, account, controller),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            SizedBox(
              width: _AccountsVenueTableColumns.venue,
              child: _UserCell(account: account, isVenue: true, tableLayout: true),
            ),
            SizedBox(
              width: _AccountsVenueTableColumns.category,
              child: _Pill(
                label: categoryLabel,
                color: venueCategoryColor(category),
                singleLine: true,
              ),
            ),
            SizedBox(
              width: contactW,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    account.email,
                    style: const TextStyle(fontSize: 12),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    softWrap: false,
                  ),
                  if (phone != null && phone.isNotEmpty)
                    Text(
                      phone,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AdminTheme.textSecondary,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      softWrap: false,
                    ),
                ],
              ),
            ),
            SizedBox(
              width: _AccountsVenueTableColumns.city,
              child: Row(
                children: [
                  const Icon(Icons.location_on_outlined, size: 14, color: Color(0xFF3B82F6)),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      '${account.city}, ${account.state}',
                      style: const TextStyle(fontSize: 12),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      softWrap: false,
                    ),
                  ),
                ],
              ),
            ),
            SizedBox(
              width: _AccountsVenueTableColumns.created,
              child: Text(
                formatDate(account.createdAt),
                style: const TextStyle(fontSize: 12),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            const SizedBox(
              width: _AccountsVenueTableColumns.status,
              child: _StatusPill(label: 'Ativo'),
            ),
            SizedBox(
              width: _AccountsVenueTableColumns.actions,
              child: TextButton(
                key: Key('admin-venue-profile-${account.venueId ?? account.id}'),
                onPressed: account.venueId == null
                    ? null
                    : () => openAdminVenueProfile(context, account.venueId!),
                child: const Text('Perfil'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class AccountsVenueMobileCard extends StatelessWidget {
  const AccountsVenueMobileCard({
    super.key,
    required this.account,
    required this.controller,
  });

  final AdminAccount account;
  final AccountsController controller;

  @override
  Widget build(BuildContext context) {
    final category = account.venueCategory?.trim();
    final categoryLabel = venueCategoryListLabel(category);

    return AdminCard(
      padding: const EdgeInsets.fromLTRB(12, 12, 4, 12),
      child: InkWell(
        onTap: () => openAdminAccount(context, account, controller),
        borderRadius: BorderRadius.circular(AdminTheme.radiusLg),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _AccountPhoto(
              imageUrl: (account.venueLogoUrl ?? account.avatarUrl)?.trim(),
              displayName: account.displayName,
              accent: AdminTheme.purple,
              fallbackIcon: Icons.storefront_outlined,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(
                      account.displayName,
                      maxLines: 1,
                      softWrap: false,
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                    ),
                  ),
                  const SizedBox(height: 6),
                  _Pill(
                    label: categoryLabel,
                    color: venueCategoryColor(category),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      const Icon(Icons.location_on_outlined, size: 14, color: Color(0xFF3B82F6)),
                      const SizedBox(width: 4),
                      Expanded(
                        child: Text(
                          '${account.city}, ${account.state}',
                          style: const TextStyle(fontSize: 12),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(
                  'Cadastro em ${formatDate(account.createdAt)}',
                  style: const TextStyle(fontSize: 11, color: AdminTheme.textSecondary),
                ),
                const SizedBox(height: 6),
                const _StatusPill(label: 'Ativo'),
                TextButton(
                  key: Key('admin-venue-profile-${account.venueId ?? account.id}'),
                  onPressed: account.venueId == null
                      ? null
                      : () => openAdminVenueProfile(context, account.venueId!),
                  child: const Text('Perfil'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class AccountsUserTable extends StatelessWidget {
  const AccountsUserTable({
    super.key,
    required this.accounts,
    required this.isVenue,
    required this.controller,
  });

  final List<AdminAccount> accounts;
  final bool isVenue;
  final AccountsController controller;

  @override
  Widget build(BuildContext context) {
    return AdminCard(
      padding: EdgeInsets.zero,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final tableW = _AccountsUserTableColumns.tableWidth(constraints.maxWidth);
          final emailW = _AccountsUserTableColumns.emailWidth(tableW);
          return SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: SizedBox(
              width: tableW,
              child: Column(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    decoration: const BoxDecoration(
                      border: Border(bottom: BorderSide(color: AdminTheme.border)),
                    ),
                    child: Row(
                      children: [
                        SizedBox(
                          width: _AccountsUserTableColumns.user,
                          child: Text(
                            isVenue ? 'Estabelecimento' : 'Usuário',
                            style: _headerStyle,
                          ),
                        ),
                        SizedBox(width: emailW, child: const Text('E-mail', style: _headerStyle)),
                        SizedBox(
                          width: _AccountsUserTableColumns.ageBand,
                          child: Text(
                            isVenue ? 'Categoria' : 'Faixa etária',
                            style: _headerStyle,
                          ),
                        ),
                        const SizedBox(
                          width: _AccountsUserTableColumns.city,
                          child: Text('Cidade', style: _headerStyle),
                        ),
                        const SizedBox(
                          width: _AccountsUserTableColumns.created,
                          child: Text('Cadastro em', style: _headerStyle),
                        ),
                        const SizedBox(
                          width: _AccountsUserTableColumns.status,
                          child: Text('Status', style: _headerStyle),
                        ),
                        const SizedBox(width: _AccountsUserTableColumns.actions),
                      ],
                    ),
                  ),
                  for (var i = 0; i < accounts.length; i++) ...[
                    _AccountsTableRow(
                      account: accounts[i],
                      isVenue: isVenue,
                      controller: controller,
                      tableWidth: tableW,
                    ),
                    if (i != accounts.length - 1)
                      const Divider(height: 1, indent: 14, endIndent: 14),
                  ],
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  static const _headerStyle = TextStyle(
    fontWeight: FontWeight.w700,
    fontSize: 12,
    color: AdminTheme.textSecondary,
  );
}

class _AccountsTableRow extends StatelessWidget {
  const _AccountsTableRow({
    required this.account,
    required this.isVenue,
    required this.controller,
    required this.tableWidth,
  });

  final AdminAccount account;
  final bool isVenue;
  final AccountsController controller;
  final double tableWidth;

  @override
  Widget build(BuildContext context) {
    final emailW = _AccountsUserTableColumns.emailWidth(tableWidth);
    final ageLabel = isVenue
        ? venueCategoryListLabel(account.venueCategory)
        : ageBandLabel(account.ageBand);
    final ageColor =
        isVenue ? AdminTheme.purple : ageBandAccent(account.ageBand);

    return InkWell(
      onTap: () => openAdminAccount(context, account, controller),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            SizedBox(
              width: _AccountsUserTableColumns.user,
              child: _UserCell(
                account: account,
                isVenue: isVenue,
                tableLayout: true,
              ),
            ),
            SizedBox(
              width: emailW,
              child: Tooltip(
                message: account.email,
                child: Text(
                  account.email,
                  style: const TextStyle(fontSize: 12),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  softWrap: false,
                ),
              ),
            ),
            SizedBox(
              width: _AccountsUserTableColumns.ageBand,
              child: _Pill(
                label: ageLabel,
                color: ageColor,
                singleLine: true,
              ),
            ),
            SizedBox(
              width: _AccountsUserTableColumns.city,
              child: Row(
                children: [
                  const Icon(Icons.location_on_outlined, size: 14, color: Color(0xFF3B82F6)),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      '${account.city}, ${account.state}',
                      style: const TextStyle(fontSize: 12),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      softWrap: false,
                    ),
                  ),
                ],
              ),
            ),
            SizedBox(
              width: _AccountsUserTableColumns.created,
              child: Text(
                formatDate(account.createdAt),
                style: const TextStyle(fontSize: 12),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            const SizedBox(
              width: _AccountsUserTableColumns.status,
              child: _StatusPill(label: 'Ativa'),
            ),
            SizedBox(
              width: _AccountsUserTableColumns.actions,
              child: IconButton(
                visualDensity: VisualDensity.compact,
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
                icon: const Icon(Icons.more_horiz, color: AdminTheme.textSecondary),
                onPressed: () => openAdminAccount(context, account, controller),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class AccountsMobileAccountCard extends StatelessWidget {
  const AccountsMobileAccountCard({
    super.key,
    required this.account,
    required this.isVenue,
    required this.controller,
  });

  final AdminAccount account;
  final bool isVenue;
  final AccountsController controller;

  @override
  Widget build(BuildContext context) {
    return AdminCard(
      padding: const EdgeInsets.fromLTRB(12, 12, 8, 12),
      child: InkWell(
        onTap: () => openAdminAccount(context, account, controller),
        borderRadius: BorderRadius.circular(AdminTheme.radiusLg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(child: _UserCell(account: account, isVenue: isVenue)),
                const _StatusPill(label: 'Ativa'),
                IconButton(
                  visualDensity: VisualDensity.compact,
                  icon: const Icon(Icons.more_horiz, color: AdminTheme.textSecondary),
                  onPressed: () => openAdminAccount(context, account, controller),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                Expanded(
                  child: Text(
                    account.email,
                    maxLines: 1,
                    softWrap: false,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12, color: AdminTheme.textSecondary),
                  ),
                ),
                const SizedBox(width: 8),
                _Pill(
                  label: isVenue
                      ? venueCategoryListLabel(account.venueCategory)
                      : ageBandLabel(account.ageBand),
                  color: isVenue ? AdminTheme.purple : ageBandAccent(account.ageBand),
                  singleLine: true,
                ),
              ],
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.location_on_outlined, size: 14, color: Color(0xFF3B82F6)),
                    const SizedBox(width: 4),
                    Text('${account.city}, ${account.state}', style: const TextStyle(fontSize: 12)),
                  ],
                ),
                Text(
                  'Cadastro em ${formatDate(account.createdAt)}',
                  style: const TextStyle(fontSize: 12, color: AdminTheme.textSecondary),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

String _accountPhotoInitials(String name) {
  final parts = name.trim().split(RegExp(r'\s+'));
  if (parts.isEmpty || parts.first.isEmpty) return '?';
  if (parts.length == 1) {
    return parts.first[0].toUpperCase();
  }
  return '${parts.first[0].toUpperCase()}${parts[1][0].toUpperCase()}';
}

class _AccountPhoto extends StatelessWidget {
  const _AccountPhoto({
    required this.imageUrl,
    required this.displayName,
    required this.accent,
    required this.fallbackIcon,
  });

  final String? imageUrl;
  final String displayName;
  final Color accent;
  final IconData fallbackIcon;

  @override
  Widget build(BuildContext context) {
    final resolved = ApiConfig.resolveMediaUrl(imageUrl) ?? '';
    return ClipRRect(
      borderRadius: BorderRadius.circular(10),
      child: SizedBox(
        width: 44,
        height: 44,
        child: resolved.isNotEmpty
            ? Image.network(
                resolved,
                fit: BoxFit.cover,
                width: 44,
                height: 44,
                errorBuilder: (_, __, ___) => _placeholder(),
              )
            : _placeholder(),
      ),
    );
  }

  Widget _placeholder() {
    return ColoredBox(
      color: accent.withValues(alpha: 0.12),
      child: Center(
        child: displayName.trim().isNotEmpty
            ? Text(
                _accountPhotoInitials(displayName),
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 15,
                  color: accent,
                ),
              )
            : Icon(fallbackIcon, color: accent, size: 22),
      ),
    );
  }
}

class _UserCell extends StatelessWidget {
  const _UserCell({
    required this.account,
    required this.isVenue,
    this.tableLayout = false,
  });

  final AdminAccount account;
  final bool isVenue;
  final bool tableLayout;

  @override
  Widget build(BuildContext context) {
    final name = account.displayName;
    final photoUrl = isVenue
        ? (account.venueLogoUrl ?? account.avatarUrl)?.trim()
        : account.avatarUrl?.trim();
    final accent = isVenue ? AdminTheme.purple : AdminTheme.orange;
    return Row(
      children: [
        _AccountPhoto(
          imageUrl: photoUrl,
          displayName: name,
          accent: accent,
          fallbackIcon:
              isVenue ? Icons.storefront_outlined : Icons.person_outline,
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              tableLayout
                  ? Text(
                      name,
                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                      maxLines: 1,
                      softWrap: false,
                      overflow: TextOverflow.ellipsis,
                    )
                  : FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text(
                        name,
                        maxLines: 1,
                        softWrap: false,
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                      ),
                    ),
              if (isVenue &&
                  !tableLayout &&
                  account.displayName != account.name)
                Text(
                  account.name,
                  style: const TextStyle(fontSize: 11, color: AdminTheme.textSecondary),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill({
    required this.label,
    required this.color,
    this.singleLine = false,
  });

  final String label;
  final Color color;
  final bool singleLine;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        constraints: singleLine ? const BoxConstraints(maxWidth: double.infinity) : null,
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text(
          label,
          style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: color),
          maxLines: singleLine ? 1 : 2,
          overflow: TextOverflow.ellipsis,
          softWrap: !singleLine,
        ),
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({this.label = 'Ativa'});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: AdminTheme.green.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        label,
        style: const TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w800,
          color: AdminTheme.green,
        ),
      ),
    );
  }
}
