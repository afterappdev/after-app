import 'package:flutter/material.dart';

import '../../core/formatters/admin_formatters.dart';
import '../../core/router/admin_navigation.dart';
import '../../core/theme/admin_theme.dart';
import '../../core/widgets/admin_layout.dart';
import '../../core/widgets/status_body.dart';
import '../../data/admin_report.dart';
import 'report_detail_screen.dart';
import 'reports_controller.dart';

Color reportTargetColor(String? type) {
  switch ((type ?? '').toUpperCase()) {
    case 'VENUE':
      return AdminTheme.orange;
    case 'BANNER':
      return AdminTheme.pink;
    case 'PHOTO':
      return const Color(0xFF3B82F6);
    case 'VIDEO':
      return AdminTheme.purple;
    case 'REVIEW':
      return const Color(0xFF6366F1);
    default:
      return AdminTheme.textSecondary;
  }
}

String reportTargetChipLabel(String? type) {
  if ((type ?? '').toUpperCase() == 'REVIEW') return 'Outro';
  return reportTargetLabel(type);
}

Color reportStatusColor(String? status) {
  switch ((status ?? '').toUpperCase()) {
    case 'PENDING':
      return AdminTheme.orange;
    case 'REVIEWING':
      return AdminTheme.purple;
    case 'RESOLVED':
      return AdminTheme.green;
    case 'REJECTED':
      return AdminTheme.pink;
    default:
      return AdminTheme.textSecondary;
  }
}

String reportListTitle(AdminReport report) {
  final desc = report.description?.trim();
  if (desc != null && desc.isNotEmpty) {
    final line = desc.split(RegExp(r'[\n\r]')).first.trim();
    if (line.isNotEmpty) return line;
  }
  return reportReasonLabel(report.reason);
}

String reportListDescription(AdminReport report) {
  final desc = report.description?.trim();
  if (desc != null && desc.isNotEmpty) {
    final parts = desc.split(RegExp(r'[\n\r]')).map((e) => e.trim()).where((e) => e.isNotEmpty).toList();
    if (parts.length > 1) return parts.sublist(1).join(' · ');
    if (reportListTitle(report) != desc) return desc;
  }
  return report.targetLabel;
}

String reportReporterLabel(AdminReport report) {
  final name = report.reporterName?.trim();
  if (name != null && name.isNotEmpty) return name;
  return 'Usuário';
}

String reportReporterMeta(AdminReport report) {
  final id = report.reporterId;
  if (id == null || id.isEmpty) return 'Denunciado por usuário';
  final suffix = id.length > 4 ? id.substring(id.length - 4) : id;
  return 'ID: #$suffix';
}

String relativeReportTime(DateTime? value) {
  if (value == null) return '—';
  final local = value.toLocal();
  final diff = DateTime.now().difference(local);
  if (diff.inMinutes < 1) return 'agora';
  if (diff.inMinutes < 60) return 'há ${diff.inMinutes} min';
  if (diff.inHours < 48) return 'há ${diff.inHours} horas';
  if (diff.inDays < 14) return 'há ${diff.inDays} dias';
  return formatDateTime(local);
}

class ReportsFiltersPanel extends StatelessWidget {
  const ReportsFiltersPanel({
    super.key,
    required this.controller,
    required this.searchController,
  });

  final ReportsController controller;
  final TextEditingController searchController;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 8,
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
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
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
          const SizedBox(height: 8),
          TextField(
            controller: searchController,
            onChanged: controller.setSearchQuery,
            decoration: const InputDecoration(
              hintText: 'Buscar denúncia...',
              prefixIcon: Icon(Icons.search),
            ),
          ),
        ],
      ),
    );
  }
}

class ReportsSummaryRow extends StatelessWidget {
  const ReportsSummaryRow({
    super.key,
    required this.pending,
    required this.reviewing,
    required this.resolved,
  });

  final int pending;
  final int reviewing;
  final int resolved;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final compact = constraints.maxWidth < 560;
        final cards = [
          _SummaryCard(
            label: 'Pendentes',
            value: formatCount(pending),
            icon: Icons.schedule_outlined,
            tint: AdminTheme.orange,
          ),
          _SummaryCard(
            label: 'Em análise',
            value: formatCount(reviewing),
            icon: Icons.manage_search_outlined,
            tint: AdminTheme.purple,
          ),
          _SummaryCard(
            label: 'Resolvidas',
            value: formatCount(resolved),
            icon: Icons.check_circle_outline,
            tint: AdminTheme.green,
          ),
        ];
        if (compact) {
          return Column(
            children: [
              for (var i = 0; i < cards.length; i++) ...[
                if (i > 0) const SizedBox(height: 10),
                cards[i],
              ],
            ],
          );
        }
        return Row(
          children: [
            for (var i = 0; i < cards.length; i++) ...[
              if (i > 0) const SizedBox(width: 10),
              Expanded(child: cards[i]),
            ],
          ],
        );
      },
    );
  }
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({
    required this.label,
    required this.value,
    required this.icon,
    required this.tint,
  });

  final String label;
  final String value;
  final IconData icon;
  final Color tint;

  @override
  Widget build(BuildContext context) {
    return AdminCard(
      padding: const EdgeInsets.all(14),
      child: Row(
        children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: tint.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, color: tint, size: 24),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  value,
                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 24, height: 1),
                ),
                Text(
                  label,
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                ),
                Text(
                  'do total',
                  style: TextStyle(fontSize: 11, color: AdminTheme.textSecondary),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

Future<bool?> openReportDetail(BuildContext context, String id) {
  return pushAdminPage<bool>(
    context,
    location: '/denuncias/${Uri.encodeComponent(id)}',
    builder: (_) => ReportDetailScreen(id: id),
  );
}

class ReportsTable extends StatelessWidget {
  const ReportsTable({super.key, required this.reports, this.onUpdated});

  final List<AdminReport> reports;
  final VoidCallback? onUpdated;

  @override
  Widget build(BuildContext context) {
    return AdminCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: const BoxDecoration(
              border: Border(bottom: BorderSide(color: AdminTheme.border)),
            ),
            child: const Row(
              children: [
                SizedBox(width: 52),
                Expanded(flex: 2, child: Text('Conteúdo', style: _hdr)),
                Expanded(child: Text('Tipo', style: _hdr)),
                Expanded(flex: 2, child: Text('Título / Descrição', style: _hdr)),
                Expanded(flex: 2, child: Text('Denunciado por', style: _hdr)),
                Expanded(child: Text('Data', style: _hdr)),
                Expanded(child: Text('Status', style: _hdr)),
                SizedBox(width: 36),
              ],
            ),
          ),
          for (var i = 0; i < reports.length; i++) ...[
            _ReportTableRow(report: reports[i], onUpdated: onUpdated),
            if (i != reports.length - 1)
              const Divider(height: 1, indent: 14, endIndent: 14),
          ],
        ],
      ),
    );
  }

  static const _hdr = TextStyle(
    fontWeight: FontWeight.w700,
    fontSize: 11,
    color: AdminTheme.textSecondary,
  );
}

class _ReportTableRow extends StatelessWidget {
  const _ReportTableRow({required this.report, this.onUpdated});

  final AdminReport report;
  final VoidCallback? onUpdated;

  @override
  Widget build(BuildContext context) {
    final typeColor = reportTargetColor(report.targetType);
    final statusColor = reportStatusColor(report.status);

    return InkWell(
      onTap: () => _open(context),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ReportThumb(report: report),
            const SizedBox(width: 10),
            Expanded(
              flex: 2,
              child: Text(
                report.targetLabel,
                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            Expanded(
              child: _TypePill(
                label: reportTargetChipLabel(report.targetType),
                color: typeColor,
              ),
            ),
            Expanded(
              flex: 2,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    reportListTitle(report),
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  Text(
                    reportListDescription(report),
                    style: const TextStyle(fontSize: 10, color: AdminTheme.textSecondary),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
            Expanded(
              flex: 2,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    reportReporterLabel(report),
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
                  ),
                  Text(
                    reportReporterMeta(report),
                    style: const TextStyle(fontSize: 10, color: AdminTheme.textSecondary),
                  ),
                ],
              ),
            ),
            Expanded(
              child: Text(
                formatDateTime(report.createdAt),
                style: const TextStyle(fontSize: 10),
              ),
            ),
            Expanded(
              child: _StatusPill(
                label: reportStatusLabel(report.status),
                color: statusColor,
              ),
            ),
            IconButton(
              visualDensity: VisualDensity.compact,
              padding: EdgeInsets.zero,
              constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
              icon: const Icon(Icons.more_horiz, color: AdminTheme.textSecondary, size: 18),
              onPressed: () => _open(context),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _open(BuildContext context) async {
    final updated = await openReportDetail(context, report.id);
    if (updated == true && context.mounted) onUpdated?.call();
  }
}

class ReportMobileCard extends StatelessWidget {
  const ReportMobileCard({super.key, required this.report, this.onUpdated});

  final AdminReport report;
  final VoidCallback? onUpdated;

  @override
  Widget build(BuildContext context) {
    final typeColor = reportTargetColor(report.targetType);
    final statusColor = reportStatusColor(report.status);

    return AdminCard(
      padding: const EdgeInsets.fromLTRB(10, 10, 6, 10),
      child: InkWell(
        onTap: () async {
          final updated = await openReportDetail(context, report.id);
          if (updated == true) onUpdated?.call();
        },
        borderRadius: BorderRadius.circular(AdminTheme.radiusLg),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ReportThumb(report: report),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      _TypePill(
                        label: reportTargetChipLabel(report.targetType),
                        color: typeColor,
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    reportListTitle(report),
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'Denunciado por usuário',
                    style: const TextStyle(fontSize: 11, color: AdminTheme.textSecondary),
                  ),
                  Text(
                    relativeReportTime(report.createdAt),
                    style: const TextStyle(fontSize: 11, color: AdminTheme.textSecondary),
                  ),
                ],
              ),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                _StatusPill(
                  label: reportStatusLabel(report.status),
                  color: statusColor,
                ),
                const Icon(Icons.chevron_right, color: AdminTheme.textSecondary),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class ReportThumb extends StatelessWidget {
  const ReportThumb({super.key, required this.report});

  final AdminReport report;

  @override
  Widget build(BuildContext context) {
    final url = report.targetSnapshot['imageUrl']?.toString() ??
        report.targetSnapshot['logoUrl']?.toString() ??
        report.targetSnapshot['thumbnailUrl']?.toString();
    if (url == null || url.isEmpty) {
      return Container(
        width: 52,
        height: 52,
        decoration: BoxDecoration(
          color: AdminTheme.sageSoft,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Icon(
          _fallbackIcon(report.targetType),
          color: AdminTheme.textSecondary,
          size: 22,
        ),
      );
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(10),
      child: Image.network(
        url,
        width: 52,
        height: 52,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => Container(
          width: 52,
          height: 52,
          color: AdminTheme.sageSoft,
          child: const Icon(Icons.broken_image_outlined),
        ),
      ),
    );
  }

  IconData _fallbackIcon(String type) {
    switch (type.toUpperCase()) {
      case 'VIDEO':
        return Icons.videocam_outlined;
      case 'PHOTO':
        return Icons.image_outlined;
      case 'BANNER':
        return Icons.campaign_outlined;
      case 'VENUE':
        return Icons.storefront_outlined;
      default:
        return Icons.flag_outlined;
    }
  }
}

class _TypePill extends StatelessWidget {
  const _TypePill({required this.label, required this.color});

  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        label,
        style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: color),
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.label, required this.color});

  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        label,
        style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: color),
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
      ),
    );
  }
}

class ReportsPaginationBar extends StatelessWidget {
  const ReportsPaginationBar({super.key, required this.controller});

  final ReportsController controller;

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
          final caption = Text(
            'Mostrando $from a $to de ${formatCount(total)} denúncias',
            style: const TextStyle(fontSize: 12, color: AdminTheme.textSecondary),
          );
          if (compact) {
            return Column(children: [caption, const SizedBox(height: 8), controls]);
          }
          return Row(children: [Expanded(child: caption), controls]);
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
  const _PageChip({required this.label, required this.selected, required this.onTap});

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: selected ? AdminTheme.purple.withValues(alpha: 0.12) : null,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(
            color: selected ? AdminTheme.purple.withValues(alpha: 0.35) : AdminTheme.border,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontWeight: FontWeight.w700,
            fontSize: 12,
            color: selected ? AdminTheme.purple : AdminTheme.textPrimary,
          ),
        ),
      ),
    );
  }
}

class _PageIcon extends StatelessWidget {
  const _PageIcon({required this.icon, required this.enabled, required this.onTap});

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
