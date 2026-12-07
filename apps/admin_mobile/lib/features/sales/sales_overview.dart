import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../core/formatters/admin_formatters.dart';
import '../../core/router/admin_navigation.dart';
import '../../core/theme/admin_theme.dart';
import '../../core/widgets/admin_layout.dart';
import '../../core/widgets/status_body.dart';
import '../../data/admin_sale.dart';
import 'sale_detail_screen.dart';
import 'sales_controller.dart';

typedef _ProviderRow = ({
  String key,
  String label,
  IconData icon,
  Color color,
  double revenue,
  int credits,
});

String? salesRefundMark(AdminSale sale) {
  if (sale.status.toUpperCase() == 'REFUNDED' ||
      sale.hasPartialReview ||
      sale.hasOpenRefundReview) {
    return saleHistoryLabel(
      sale.status,
      partialReview: sale.hasPartialReview,
      refundReview: sale.hasOpenRefundReview,
    );
  }
  return null;
}

String salesProviderLabel(String? provider) {
  switch ((provider ?? '').trim().toLowerCase()) {
    case 'google_play':
      return 'Google Play';
    case 'app_store':
    case 'apple_app_store':
      return 'App Store';
    case 'pix':
      return 'PIX';
    case 'card':
      return 'Cartão de crédito';
    default:
      return providerLabel(provider);
  }
}

Color salesProviderColor(String? provider) {
  switch ((provider ?? '').trim().toLowerCase()) {
    case 'pix':
      return AdminTheme.green;
    case 'card':
      return AdminTheme.purple;
    case 'app_store':
    case 'apple_app_store':
      return AdminTheme.orange;
    case 'google_play':
      return const Color(0xFF3B82F6);
    default:
      return AdminTheme.textSecondary;
  }
}

bool saleIsVip(String packageKey) {
  final key = packageKey.toLowerCase();
  return key.startsWith('vip') || key.contains('vip_');
}

String saleCreditKindLabel(String packageKey) =>
    saleIsVip(packageKey) ? 'VIP' : 'Comum';

Color saleCreditKindColor(String packageKey) =>
    saleIsVip(packageKey) ? AdminTheme.purple : AdminTheme.orange;

String saleRowStatusLabel(String status) {
  if (status.toUpperCase() == 'PAID') return 'Concluída';
  return saleHistoryLabel(status);
}

String creditsCountLabel(int credits) {
  if (credits == 1) return '1 crédito';
  return '$credits créditos';
}

String yearMonthLabelPt(String yearMonth) {
  final parts = yearMonth.split('-');
  if (parts.length < 2) return yearMonth;
  final year = int.tryParse(parts[0]);
  final month = int.tryParse(parts[1]);
  if (year == null || month == null) return yearMonth;
  final formatted = DateFormat.yMMMM('pt_BR').format(DateTime(year, month));
  if (formatted.isEmpty) return yearMonth;
  return formatted[0].toUpperCase() + formatted.substring(1);
}

List<_ProviderRow> _providerRows(SalesMonthMetrics metrics) {
  final c = metrics.creditsByProvider;
  final r = metrics.revenue;
  return [
    (
      key: 'pix',
      label: 'PIX',
      icon: Icons.qr_code_2_outlined,
      color: AdminTheme.green,
      revenue: r.pix,
      credits: c.pix,
    ),
    (
      key: 'card',
      label: 'Cartão de crédito',
      icon: Icons.credit_card_outlined,
      color: AdminTheme.purple,
      revenue: r.card,
      credits: c.card,
    ),
    (
      key: 'app_store',
      label: 'App Store',
      icon: Icons.apple,
      color: AdminTheme.orange,
      revenue: r.appStore,
      credits: c.appStore,
    ),
    (
      key: 'google_play',
      label: 'Google Play',
      icon: Icons.shop_outlined,
      color: const Color(0xFF3B82F6),
      revenue: r.googlePlay,
      credits: c.googlePlay,
    ),
  ];
}

class SalesMonthFilter extends StatelessWidget {
  const SalesMonthFilter({super.key, required this.controller});

  final SalesController controller;

  @override
  Widget build(BuildContext context) {
    final dropdown = DropdownButtonHideUnderline(
      child: DropdownButton<String>(
        isExpanded: true,
        value: controller.yearMonth,
        items: [
          for (final ym in controller.monthOptions)
            DropdownMenuItem(
              value: ym,
              child: Text(yearMonthLabelPt(ym)),
            ),
        ],
        onChanged: controller.loading
            ? null
            : (value) {
                if (value != null) controller.setYearMonth(value);
              },
      ),
    );

    return AdminCard(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final compact = constraints.maxWidth < 420;
          if (compact) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Row(
                  children: [
                    Icon(Icons.calendar_month_outlined, color: AdminTheme.purple, size: 22),
                    SizedBox(width: 8),
                    Text('Filtrar por mês', style: TextStyle(fontWeight: FontWeight.w700)),
                  ],
                ),
                const SizedBox(height: 6),
                dropdown,
              ],
            );
          }
          return Row(
            children: [
              const Icon(Icons.calendar_month_outlined, color: AdminTheme.purple, size: 22),
              const SizedBox(width: 8),
              const Text('Filtrar por mês', style: TextStyle(fontWeight: FontWeight.w700)),
              const Spacer(),
              SizedBox(width: 260, child: dropdown),
            ],
          );
        },
      ),
    );
  }
}

class SalesOverviewMetrics extends StatelessWidget {
  const SalesOverviewMetrics({
    super.key,
    required this.wide,
    required this.metrics,
  });

  final bool wide;
  final SalesMonthMetrics metrics;

  @override
  Widget build(BuildContext context) {
    final providers = _providerRows(metrics);
    final totalRevenue = metrics.grossRevenueBrl;

    final kpis = [
      AdminKpiCard(
        label: 'Total de vendas no mês',
        value: formatBrl(metrics.grossRevenueBrl),
        icon: Icons.payments_outlined,
        tint: AdminTheme.purple,
      ),
      AdminKpiCard(
        label: 'Créditos vendidos (comum)',
        value: formatCount(metrics.commonCredits),
        icon: Icons.stars_rounded,
        tint: AdminTheme.green,
      ),
      AdminKpiCard(
        label: 'Créditos vendidos (VIP)',
        value: formatCount(metrics.vipCredits),
        icon: Icons.workspace_premium_outlined,
        tint: AdminTheme.purple,
      ),
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (wide)
          Row(
            children: [
              for (var i = 0; i < kpis.length; i++) ...[
                if (i > 0) const SizedBox(width: 10),
                Expanded(child: kpis[i]),
              ],
            ],
          )
        else
          Column(
            children: [
              for (var i = 0; i < kpis.length; i++) ...[
                if (i > 0) const SizedBox(height: 10),
                kpis[i],
              ],
            ],
          ),
        const SizedBox(height: 14),
        if (wide)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: _SalesModalityCard(
                  compact: false,
                  totalRevenue: totalRevenue,
                  providers: providers,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _SalesPlatformGrid(
                  compact: false,
                  yearMonth: metrics.yearMonth,
                  providers: providers,
                ),
              ),
            ],
          )
        else ...[
          _SalesModalityCard(
            compact: true,
            totalRevenue: totalRevenue,
            providers: providers,
          ),
          const SizedBox(height: 10),
          _SalesPlatformGrid(
            compact: true,
            yearMonth: metrics.yearMonth,
            providers: providers,
          ),
        ],
      ],
    );
  }
}

class _SalesModalityCard extends StatelessWidget {
  const _SalesModalityCard({
    required this.compact,
    required this.totalRevenue,
    required this.providers,
  });

  final bool compact;
  final double totalRevenue;
  final List<_ProviderRow> providers;

  @override
  Widget build(BuildContext context) {
    final sections = <PieChartSectionData>[];
    for (final row in providers) {
      if (row.revenue <= 0) continue;
      sections.add(
        PieChartSectionData(
          value: row.revenue,
          color: row.color,
          radius: 34,
          title: '',
        ),
      );
    }
    if (sections.isEmpty) {
      sections.add(
        PieChartSectionData(
          value: 1,
          color: AdminTheme.border,
          radius: 34,
          title: '',
        ),
      );
    }

    return AdminCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Vendas por modalidade',
            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
          ),
          const SizedBox(height: 4),
          Text(
            'Total no mês: ${formatBrl(totalRevenue)}',
            style: const TextStyle(fontSize: 12, color: AdminTheme.textSecondary),
          ),
          const SizedBox(height: 12),
          _DonutWithLegend(
            compact: compact,
            chart: PieChart(
              PieChartData(
                sectionsSpace: 2,
                centerSpaceRadius: 40,
                sections: sections,
              ),
            ),
            legend: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final row in providers) ...[
                  _modalityLegendRow(
                    row,
                    totalRevenue <= 0 ? 0 : row.revenue / totalRevenue,
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _modalityLegendRow(_ProviderRow row, double share) {
    final pct = (share * 100).round();
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 8,
            height: 8,
            margin: const EdgeInsets.only(top: 5),
            decoration: BoxDecoration(color: row.color, shape: BoxShape.circle),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  row.label,
                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                ),
                Text(
                  '${formatBrl(row.revenue)} · ${formatCount(row.credits)} créditos · $pct%',
                  style: const TextStyle(fontSize: 11, color: AdminTheme.textSecondary),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _SalesPlatformGrid extends StatelessWidget {
  const _SalesPlatformGrid({
    required this.compact,
    required this.yearMonth,
    required this.providers,
  });

  final bool compact;
  final String yearMonth;
  final List<_ProviderRow> providers;

  @override
  Widget build(BuildContext context) {
    return AdminCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Expanded(
                child: Text(
                  'Vendas por plataforma',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                ),
              ),
              Text(
                yearMonthLabelPt(yearMonth),
                style: const TextStyle(fontSize: 11, color: AdminTheme.textSecondary),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (compact)
            Column(
              children: [
                for (var i = 0; i < providers.length; i += 2) ...[
                  if (i > 0) const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(child: _PlatformMiniCard(row: providers[i])),
                      if (i + 1 < providers.length) ...[
                        const SizedBox(width: 10),
                        Expanded(child: _PlatformMiniCard(row: providers[i + 1])),
                      ],
                    ],
                  ),
                ],
              ],
            )
          else
            Row(
              children: [
                for (var i = 0; i < providers.length; i++) ...[
                  if (i > 0) const SizedBox(width: 8),
                  Expanded(child: _PlatformMiniCard(row: providers[i])),
                ],
              ],
            ),
        ],
      ),
    );
  }
}

class _PlatformMiniCard extends StatelessWidget {
  const _PlatformMiniCard({required this.row});

  final _ProviderRow row;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 10),
      decoration: BoxDecoration(
        color: row.color.withValues(alpha: 0.07),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: row.color.withValues(alpha: 0.15)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(row.icon, color: row.color, size: 22),
          const SizedBox(height: 8),
          Text(
            row.label,
            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12, color: row.color),
          ),
          const SizedBox(height: 4),
          Text(
            '${formatCount(row.credits)} créditos',
            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
          ),
          Text(
            formatBrl(row.revenue),
            style: const TextStyle(fontSize: 11, color: AdminTheme.textSecondary),
          ),
        ],
      ),
    );
  }
}

class _DonutWithLegend extends StatelessWidget {
  const _DonutWithLegend({
    required this.compact,
    required this.chart,
    required this.legend,
  });

  final bool compact;
  final Widget chart;
  final Widget legend;

  @override
  Widget build(BuildContext context) {
    if (compact) {
      return Column(
        children: [
          SizedBox(height: 156, child: chart),
          const SizedBox(height: 8),
          legend,
        ],
      );
    }
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(flex: 3, child: SizedBox(height: 156, child: chart)),
        const SizedBox(width: 8),
        Expanded(flex: 4, child: legend),
      ],
    );
  }
}

class SalesAdvancedFilters extends StatelessWidget {
  const SalesAdvancedFilters({super.key, required this.controller});

  final SalesController controller;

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
                label: 'Todas plataformas',
                selected: controller.provider == null,
                onTap: () => controller.setProvider(null),
              ),
              AdminFilterChip(
                label: 'Google Play',
                selected: controller.provider == 'google_play',
                onTap: () => controller.setProvider('google_play'),
              ),
              AdminFilterChip(
                label: 'App Store',
                selected: controller.provider == 'app_store',
                onTap: () => controller.setProvider('app_store'),
              ),
              AdminFilterChip(
                label: 'PIX',
                selected: controller.provider == 'pix',
                onTap: () => controller.setProvider('pix'),
              ),
              AdminFilterChip(
                key: const Key('sales-provider-card'),
                label: 'Cartão de crédito',
                selected: controller.provider == 'card',
                onTap: () => controller.setProvider('card'),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              AdminFilterChip(
                label: 'Todas',
                selected: controller.status == null,
                onTap: () => controller.setStatus(null),
              ),
              AdminFilterChip(
                key: const Key('sales-status-paid'),
                label: 'Pagas',
                selected: controller.status == 'paid',
                onTap: () => controller.setStatus('paid'),
              ),
              AdminFilterChip(
                key: const Key('sales-status-refunded'),
                label: 'Reembolsadas',
                selected: controller.status == 'refunded',
                onTap: () => controller.setStatus('refunded'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class SalesLatestHeader extends StatelessWidget {
  const SalesLatestHeader({super.key, this.showSort = false});

  final bool showSort;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        const Text(
          'Últimas vendas',
          style: TextStyle(
            fontWeight: FontWeight.w800,
            fontSize: 16,
            color: AdminTheme.textPrimary,
          ),
        ),
        const Spacer(),
        if (showSort)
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
    );
  }
}

Future<void> openSaleDetail(BuildContext context, AdminSale sale) {
  return pushAdminPage<void>(
    context,
    location: '/vendas/${Uri.encodeComponent(sale.id)}',
    builder: (_) => SaleDetailScreen(id: sale.id),
  );
}

class SalesTable extends StatelessWidget {
  const SalesTable({
    super.key,
    required this.sales,
    required this.refundMark,
  });

  final List<AdminSale> sales;
  final String? Function(AdminSale sale) refundMark;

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
                Expanded(flex: 2, child: Text('Data e hora', style: _hdr)),
                Expanded(flex: 2, child: Text('Plataforma', style: _hdr)),
                Expanded(child: Text('Tipo', style: _hdr)),
                Expanded(child: Text('Créditos', style: _hdr)),
                Expanded(child: Text('Valor', style: _hdr)),
                Expanded(flex: 2, child: Text('Estabelecimento', style: _hdr)),
                Expanded(child: Text('Status', style: _hdr)),
                SizedBox(width: 36),
              ],
            ),
          ),
          for (var i = 0; i < sales.length; i++) ...[
            _SalesTableRow(sale: sales[i], refundMark: refundMark),
            if (i != sales.length - 1)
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

class _SalesTableRow extends StatelessWidget {
  const _SalesTableRow({required this.sale, required this.refundMark});

  final AdminSale sale;
  final String? Function(AdminSale sale) refundMark;

  @override
  Widget build(BuildContext context) {
    final mark = refundMark(sale);
    final statusLabel = mark ?? saleRowStatusLabel(sale.status);
    final statusColor = mark != null ? AdminTheme.pink : AdminTheme.green;

    return InkWell(
      onTap: () => openSaleDetail(context, sale),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Expanded(
              flex: 2,
              child: Text(
                formatDateTime(sale.confirmedAt),
                style: const TextStyle(fontSize: 11),
              ),
            ),
            Expanded(
              flex: 2,
              child: Row(
                children: [
                  Icon(
                    _providerIcon(sale.provider),
                    size: 16,
                    color: salesProviderColor(sale.provider),
                  ),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      salesProviderLabel(sale.provider),
                      style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: _KindPill(
                label: saleCreditKindLabel(sale.packageKey),
                color: saleCreditKindColor(sale.packageKey),
              ),
            ),
            Expanded(
              child: Text(
                creditsCountLabel(sale.credits),
                style: const TextStyle(fontSize: 11),
              ),
            ),
            Expanded(
              child: Text(
                formatBrl(sale.amountPaid),
                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
              ),
            ),
            Expanded(
              flex: 2,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    sale.venueName,
                    style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const Text(
                    'Estabelecimento',
                    style: TextStyle(fontSize: 10, color: AdminTheme.textSecondary),
                  ),
                ],
              ),
            ),
            Expanded(child: _StatusPill(label: statusLabel, color: statusColor)),
            IconButton(
              visualDensity: VisualDensity.compact,
              padding: EdgeInsets.zero,
              constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
              icon: const Icon(Icons.more_horiz, color: AdminTheme.textSecondary, size: 18),
              onPressed: () => openSaleDetail(context, sale),
            ),
          ],
        ),
      ),
    );
  }
}

class SalesMobileCard extends StatelessWidget {
  const SalesMobileCard({
    super.key,
    required this.sale,
    required this.refundMark,
  });

  final AdminSale sale;
  final String? Function(AdminSale sale) refundMark;

  @override
  Widget build(BuildContext context) {
    final mark = refundMark(sale);
    final statusLabel = mark ?? saleRowStatusLabel(sale.status);
    final statusColor = mark != null ? AdminTheme.pink : AdminTheme.green;

    return AdminCard(
      padding: const EdgeInsets.fromLTRB(12, 12, 8, 12),
      child: InkWell(
        onTap: () => openSaleDetail(context, sale),
        borderRadius: BorderRadius.circular(AdminTheme.radiusLg),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              _providerIcon(sale.provider),
              color: salesProviderColor(sale.provider),
              size: 22,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    salesProviderLabel(sale.provider),
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      _KindPill(
                        label: saleCreditKindLabel(sale.packageKey),
                        color: saleCreditKindColor(sale.packageKey),
                      ),
                      Text(
                        creditsCountLabel(sale.credits),
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                      ),
                      Text(
                        formatBrl(sale.amountPaid),
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    formatDateTime(sale.confirmedAt),
                    style: const TextStyle(fontSize: 11, color: AdminTheme.textSecondary),
                  ),
                ],
              ),
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                _StatusPill(label: statusLabel, color: statusColor),
                IconButton(
                  visualDensity: VisualDensity.compact,
                  padding: EdgeInsets.zero,
                  constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                  icon: const Icon(Icons.more_vert, size: 20, color: AdminTheme.textSecondary),
                  onPressed: () => openSaleDetail(context, sale),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _KindPill extends StatelessWidget {
  const _KindPill({required this.label, required this.color});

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

IconData _providerIcon(String? provider) {
  switch ((provider ?? '').toLowerCase()) {
    case 'pix':
      return Icons.qr_code_2_outlined;
    case 'card':
      return Icons.credit_card_outlined;
    case 'app_store':
      return Icons.apple;
    case 'google_play':
      return Icons.shop_outlined;
    default:
      return Icons.payments_outlined;
  }
}

class SalesPaginationBar extends StatelessWidget {
  const SalesPaginationBar({super.key, required this.controller});

  final SalesController controller;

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
            'Mostrando $from a $to de ${formatCount(total)} vendas',
            style: const TextStyle(fontSize: 12, color: AdminTheme.textSecondary),
          );

          if (compact) {
            return Column(
              children: [
                caption,
                const SizedBox(height: 8),
                controls,
              ],
            );
          }
          return Row(
            children: [
              Expanded(child: caption),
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
