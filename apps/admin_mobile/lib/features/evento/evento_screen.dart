import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/theme/admin_theme.dart';
import '../../core/widgets/admin_layout.dart';
import '../../core/widgets/status_body.dart';
import 'evento_controller.dart';
import 'evento_overview.dart';

class EventoScreen extends StatefulWidget {
  const EventoScreen({super.key});

  @override
  State<EventoScreen> createState() => _EventoScreenState();
}

class _EventoScreenState extends State<EventoScreen> {
  final _search = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<EventoController>().load();
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _onDaySelected(String sectionKey) {
    final controller = context.read<EventoController>();
    if (_search.text.isNotEmpty) {
      _search.clear();
      controller.setSearchQuery('');
    }
    controller.selectSection(sectionKey);
  }

  void _backToSelection() {
    if (_search.text.isNotEmpty) _search.clear();
    context.read<EventoController>().clearSelection();
  }

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<EventoController>();
    final wide = MediaQuery.sizeOf(context).width >= kAdminDesktopBreakpoint;
    final selected = controller.selectedSection;

    if (controller.loading && controller.sections.isEmpty) {
      return const StatusBody.loading(message: 'Carregando evento...');
    }
    if (controller.error != null && controller.sections.isEmpty) {
      return StatusBody.error(message: controller.error!, onRetry: controller.load);
    }

    return AdminScrollPage(
      title: 'Eventos',
      subtitle: 'Selecione o dia e faça o check-in',
      onRefresh: controller.refresh,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (selected == null) ...[
              EventoDayButtons(
                controller: controller,
                onSelected: _onDaySelected,
              ),
              const SizedBox(height: 20),
              const Text(
                'Toque em um evento para abrir a lista de participantes.',
                textAlign: TextAlign.center,
                style: TextStyle(color: AdminTheme.muted, fontSize: 13),
              ),
            ],
            if (selected != null) ...[
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  key: const Key('evento-back-to-selection'),
                  onPressed: _backToSelection,
                  icon: const Icon(Icons.arrow_back),
                  label: const Text('Voltar à seleção'),
                ),
              ),
              const SizedBox(height: 8),
              EventoSectionCard(
                state: selected,
                controller: controller,
                searchController: _search,
                wide: wide,
                users: controller.visibleUsers(selected),
              ),
            ],
          ],
        ),
      ),
    );
  }
}