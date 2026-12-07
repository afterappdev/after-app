import 'package:flutter/material.dart';

import '../../core/formatters/admin_formatters.dart';
import '../../core/theme/admin_theme.dart';
import '../../core/widgets/status_body.dart';
import '../../data/admin_evento.dart';
import 'evento_controller.dart';

class EventoDayButtons extends StatelessWidget {
  const EventoDayButtons({
    super.key,
    required this.controller,
    required this.onSelected,
  });

  final EventoController controller;
  final ValueChanged<String> onSelected;

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 520;
    final children = [
      for (final state in controller.sections)
        _EventoDayButton(
          title: state.section.displayTitle,
          checked: controller.checkedCount(state),
          total: state.users.length,
          selected: controller.selectedSectionKey == state.section.key,
          onTap: () => onSelected(state.section.key),
          expanded: wide,
        ),
    ];

    if (wide) {
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0) const SizedBox(width: 12),
            Expanded(child: children[i]),
          ],
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < children.length; i++) ...[
          if (i > 0) const SizedBox(height: 10),
          children[i],
        ],
      ],
    );
  }
}

class _EventoDayButton extends StatelessWidget {
  const _EventoDayButton({
    required this.title,
    required this.checked,
    required this.total,
    required this.selected,
    required this.onTap,
    required this.expanded,
  });

  final String title;
  final int checked;
  final int total;
  final bool selected;
  final VoidCallback onTap;
  final bool expanded;

  @override
  Widget build(BuildContext context) {
    final bg = selected
        ? AdminTheme.orange.withValues(alpha: 0.14)
        : Colors.white;
    final border = selected ? AdminTheme.orange : AdminTheme.border;
    final titleColor = selected ? AdminTheme.orange : AdminTheme.textPrimary;

    return Material(
      color: bg,
      borderRadius: BorderRadius.circular(AdminTheme.radiusLg),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(AdminTheme.radiusLg),
        child: Container(
          width: expanded ? double.infinity : null,
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AdminTheme.radiusLg),
            border: Border.all(color: border, width: selected ? 1.5 : 1),
            boxShadow: selected ? null : AdminTheme.cardShadow,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 15,
                  color: titleColor,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                '${formatCount(checked)} conferidos · ${formatCount(total)} na lista',
                style: const TextStyle(
                  fontSize: 12,
                  color: AdminTheme.textSecondary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class EventoSectionCard extends StatelessWidget {
  const EventoSectionCard({
    super.key,
    required this.state,
    required this.controller,
    required this.searchController,
    required this.wide,
    required this.users,
  });

  final EventoSectionState state;
  final EventoController controller;
  final TextEditingController searchController;
  final bool wide;
  final List<AdminEventoUser> users;

  @override
  Widget build(BuildContext context) {
    final sectionKey = state.section.key;
    final checked = controller.checkedCount(state);
    return AdminCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            state.section.displayTitle,
            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
          ),
          const SizedBox(height: 4),
          Text(
            '${formatCount(checked)} conferidos de ${formatCount(state.users.length)} na lista',
            style: const TextStyle(fontSize: 12, color: AdminTheme.textSecondary),
          ),
          if (state.truncated) ...[
            const SizedBox(height: 4),
            const Text(
              'Lista limitada. Refine a busca se necessário.',
              style: TextStyle(fontSize: 11, color: AdminTheme.pink),
            ),
          ],
          const SizedBox(height: 12),
          TextField(
            controller: searchController,
            onChanged: controller.setSearchQuery,
            decoration: const InputDecoration(
              hintText: 'Buscar participante...',
              prefixIcon: Icon(Icons.search),
            ),
          ),
          const SizedBox(height: 12),
          if (users.isEmpty)
            const Text(
              'Nenhum usuário encontrado.',
              style: TextStyle(color: AdminTheme.muted),
            )
          else if (wide)
            EventoUsersTable(
              users: users,
              controller: controller,
              sectionKey: sectionKey,
            )
          else
            for (final user in users) ...[
              EventoUserMobileRow(
                user: user,
                sectionKey: sectionKey,
                controller: controller,
                checked: state.checkedByUserId[user.id] == true,
              ),
              const SizedBox(height: 8),
            ],
        ],
      ),
    );
  }
}

class EventoUsersTable extends StatelessWidget {
  const EventoUsersTable({
    super.key,
    required this.users,
    required this.controller,
    required this.sectionKey,
  });

  final List<AdminEventoUser> users;
  final EventoController controller;
  final String sectionKey;

  @override
  Widget build(BuildContext context) {
    final state = controller.sections.firstWhere(
      (s) => s.section.key == sectionKey,
    );
    return Column(
      children: [
        const Row(
          children: [
            Expanded(flex: 2, child: Text('Usuário', style: _hdr)),
            Expanded(flex: 2, child: Text('E-mail', style: _hdr)),
            Expanded(child: Text('Cidade', style: _hdr)),
            Expanded(child: Text('Cadastro', style: _hdr)),
            SizedBox(width: 72, child: Text('Check', style: _hdr, textAlign: TextAlign.center)),
          ],
        ),
        const Divider(height: 16),
        for (final user in users) ...[
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Expanded(
                flex: 2,
                child: Text(user.name, style: const TextStyle(fontWeight: FontWeight.w700)),
              ),
              Expanded(
                flex: 2,
                child: Text(user.email, style: const TextStyle(fontSize: 12)),
              ),
              Expanded(
                child: Text(
                  user.city.isEmpty ? '—' : '${user.city}, ${user.state}',
                  style: const TextStyle(fontSize: 12),
                ),
              ),
              Expanded(
                child: Text(formatDate(user.createdAt), style: const TextStyle(fontSize: 12)),
              ),
              SizedBox(
                width: 72,
                child: Center(
                  child: Switch(
                    value: state.checkedByUserId[user.id] == true,
                    activeThumbColor: AdminTheme.orange,
                    onChanged: controller.isToggling(user.id, sectionKey)
                        ? null
                        : (value) => controller.toggleChecked(
                              sectionKey: sectionKey,
                              userId: user.id,
                              checked: value,
                            ),
                  ),
                ),
              ),
            ],
          ),
          if (user != users.last) const Divider(height: 12),
        ],
      ],
    );
  }

  static const _hdr = TextStyle(
    fontWeight: FontWeight.w700,
    fontSize: 11,
    color: AdminTheme.textSecondary,
  );
}

class EventoUserMobileRow extends StatelessWidget {
  const EventoUserMobileRow({
    super.key,
    required this.user,
    required this.sectionKey,
    required this.controller,
    required this.checked,
  });

  final AdminEventoUser user;
  final String sectionKey;
  final EventoController controller;
  final bool checked;

  @override
  Widget build(BuildContext context) {
    final city = user.city.isEmpty ? '—' : '${user.city}, ${user.state}';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        border: Border.all(color: AdminTheme.border),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(user.name, style: const TextStyle(fontWeight: FontWeight.w800)),
                Text(user.email, style: const TextStyle(fontSize: 12)),
                Text(
                  '$city · ${formatDate(user.createdAt)}',
                  style: const TextStyle(fontSize: 11, color: AdminTheme.textSecondary),
                ),
              ],
            ),
          ),
          Switch(
            value: checked,
            activeThumbColor: AdminTheme.orange,
            onChanged: controller.isToggling(user.id, sectionKey)
                ? null
                : (value) => controller.toggleChecked(
                      sectionKey: sectionKey,
                      userId: user.id,
                      checked: value,
                    ),
          ),
        ],
      ),
    );
  }
}