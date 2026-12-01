import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/theme/admin_theme.dart';
import '../../core/widgets/admin_layout.dart';
import '../../core/widgets/status_body.dart';
import 'reports_controller.dart';
import 'reports_overview.dart';

class ReportsScreen extends StatefulWidget {
  const ReportsScreen({super.key});

  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> {
  final _search = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final c = context.read<ReportsController>();
      c.loadSummary();
      c.load();
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _onListUpdated() async {
    await context.read<ReportsController>().refreshAll();
  }

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<ReportsController>();
    return AdminScrollPage(
      title: 'Denúncias',
      subtitle: 'Gerencie as denúncias do After',
      onRefresh: controller.refreshAll,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final wide = constraints.maxWidth >= 900;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: ReportsSummaryRow(
                  pending: controller.pendingTotal,
                  reviewing: controller.reviewingTotal,
                  resolved: controller.resolvedTotal,
                ),
              ),
              const SizedBox(height: 14),
              _ReportFilterGroup(
                title: 'Status',
                children: [
                  AdminFilterChip(
                    label: 'Pendentes',
                    selected: controller.status == 'PENDING',
                    onTap: () => controller.setStatus('PENDING'),
                  ),
                  AdminFilterChip(
                    label: 'Em análise',
                    selected: controller.status == 'REVIEWING',
                    onTap: () => controller.setStatus('REVIEWING'),
                  ),
                  AdminFilterChip(
                    label: 'Resolvidas',
                    selected: controller.status == 'RESOLVED',
                    onTap: () => controller.setStatus('RESOLVED'),
                  ),
                  AdminFilterChip(
                    label: 'Todas',
                    selected: controller.status == null,
                    onTap: () => controller.setStatus(null),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              _ReportFilterGroup(
                title: 'Tipo',
                children: [
                  AdminFilterChip(
                    label: 'Todos',
                    selected: controller.targetType == null,
                    onTap: () => controller.setTargetType(null),
                  ),
                  AdminFilterChip(
                    label: 'Estabelecimento',
                    selected: controller.targetType == 'VENUE',
                    onTap: () => controller.setTargetType('VENUE'),
                  ),
                  AdminFilterChip(
                    label: 'Promoção',
                    selected: controller.targetType == 'BANNER',
                    onTap: () => controller.setTargetType('BANNER'),
                  ),
                  AdminFilterChip(
                    label: 'Foto',
                    selected: controller.targetType == 'PHOTO',
                    onTap: () => controller.setTargetType('PHOTO'),
                  ),
                  AdminFilterChip(
                    label: 'Vídeo',
                    selected: controller.targetType == 'VIDEO',
                    onTap: () => controller.setTargetType('VIDEO'),
                  ),
                  AdminFilterChip(
                    label: 'Outro',
                    selected: controller.targetType == 'REVIEW',
                    onTap: () => controller.setTargetType('REVIEW'),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: TextField(
                  controller: _search,
                  onChanged: controller.setQuery,
                  decoration: InputDecoration(
                    hintText: 'Buscar denúncia...',
                    prefixIcon: const Icon(Icons.search),
                    filled: true,
                    fillColor: AdminTheme.background,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: const BorderSide(color: AdminTheme.border),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: const BorderSide(color: AdminTheme.border),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              _list(controller, wide: wide),
            ],
          );
        },
      ),
    );
  }

  Widget _list(ReportsController controller, {required bool wide}) {
    final items = controller.visibleItems;
    if (controller.loading && controller.items.isEmpty) {
      return const StatusBody.loading(message: 'Carregando denúncias...');
    }
    if (controller.error != null && controller.items.isEmpty) {
      return StatusBody.error(message: controller.error!, onRetry: controller.load);
    }
    if (items.isEmpty) {
      return const StatusBody.empty(
        title: 'Nenhuma denúncia',
        message: 'Não encontramos denúncias com esses filtros.',
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: wide
              ? ReportsTable(
                  reports: items,
                  onUpdated: _onListUpdated,
                )
              : Column(
                  children: [
                    for (final report in items) ...[
                      ReportMobileCard(
                        report: report,
                        onUpdated: _onListUpdated,
                      ),
                      const SizedBox(height: 10),
                    ],
                  ],
                ),
        ),
        if (controller.loading)
          const Padding(
            padding: EdgeInsets.all(16),
            child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
          ),
        ReportsPaginationBar(controller: controller),
      ],
    );
  }
}

class _ReportFilterGroup extends StatelessWidget {
  const _ReportFilterGroup({required this.title, required this.children});

  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: Text(
            title,
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 13,
              color: AdminTheme.textSecondary,
            ),
          ),
        ),
        const SizedBox(height: 8),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: Row(children: children),
        ),
      ],
    );
  }
}
