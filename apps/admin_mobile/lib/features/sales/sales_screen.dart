import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/formatters/admin_formatters.dart';
import '../../core/widgets/admin_layout.dart';
import '../../core/widgets/status_body.dart';
import '../../data/admin_sale.dart';
import 'sales_controller.dart';
import 'sales_overview.dart';

class SalesScreen extends StatefulWidget {
  const SalesScreen({super.key});

  @override
  State<SalesScreen> createState() => _SalesScreenState();
}

class _SalesScreenState extends State<SalesScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<SalesController>().load();
    });
  }

  String? _refundMark(AdminSale sale) {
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

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<SalesController>();
    return AdminScrollPage(
      title: 'Vendas',
      subtitle: 'Acompanhe as vendas de créditos do After',
      onRefresh: () => controller.load(),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final wide = constraints.maxWidth >= 900;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: SalesMonthFilter(controller: controller),
              ),
              const SizedBox(height: 14),
              if (controller.loadingMetrics)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
                )
              else if (controller.monthMetrics != null)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  child: SalesOverviewMetrics(
                    wide: wide,
                    metrics: controller.monthMetrics!,
                  ),
                )
              else if (!controller.loadingMetrics &&
                  controller.provider == null &&
                  controller.status == null)
                const Padding(
                  padding: EdgeInsets.fromLTRB(20, 0, 20, 8),
                  child: AdminUnavailablePanel(
                    title: 'Resumo do mês',
                    message: 'Não foi possível carregar os totais deste mês.',
                  ),
                ),
              const SizedBox(height: 16),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: SalesLatestHeader(showSort: !wide),
              ),
              const SizedBox(height: 8),
              SalesAdvancedFilters(controller: controller),
              const SizedBox(height: 10),
              _list(controller, wide: wide),
            ],
          );
        },
      ),
    );
  }

  Widget _list(SalesController controller, {required bool wide}) {
    if (controller.loading && controller.items.isEmpty) {
      return const StatusBody.loading(message: 'Carregando vendas...');
    }
    if (controller.error != null && controller.items.isEmpty) {
      return StatusBody.error(
        message: controller.error!,
        onRetry: controller.load,
      );
    }
    if (controller.items.isEmpty) {
      return const StatusBody.empty(
        title: 'Nenhuma venda',
        message: 'Não há vendas reais neste filtro.',
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 0),
          child: wide
              ? SalesTable(sales: controller.items, refundMark: _refundMark)
              : Column(
                  children: [
                    for (final sale in controller.items) ...[
                      SalesMobileCard(sale: sale, refundMark: _refundMark),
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
        SalesPaginationBar(controller: controller),
      ],
    );
  }
}
