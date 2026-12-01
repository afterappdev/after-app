import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/theme/admin_theme.dart';
import '../../core/widgets/admin_layout.dart';
import '../../core/widgets/status_body.dart';
import 'coupon_form_screen.dart';
import 'coupons_controller.dart';
import 'coupons_overview.dart';

class CouponsScreen extends StatefulWidget {
  const CouponsScreen({super.key});

  @override
  State<CouponsScreen> createState() => _CouponsScreenState();
}

class _CouponsScreenState extends State<CouponsScreen> {
  final _search = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<CouponsController>().load();
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _openCreate({
    required bool wide,
    required CouponsController controller,
  }) async {
    if (wide) {
      final created = await Navigator.of(context, rootNavigator: true).push<bool>(
        MaterialPageRoute(
          builder: (_) => const CouponFormScreen(),
        ),
      );
      if (created == true && mounted) {
        await controller.load();
      }
      return;
    }
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: AdminTheme.pageBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.92,
        minChildSize: 0.5,
        maxChildSize: 0.96,
        builder: (context, scrollController) => ClipRRect(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
          child: const CouponFormScreen(),
        ),
      ),
    );
    if (created == true && mounted) {
      await controller.load();
    }
  }

  Widget _listPane(CouponsController controller, {required bool wide}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: SizedBox(
            height: 48,
            child: FilledButton.icon(
              onPressed: () => _openCreate(wide: wide, controller: controller),
              style: FilledButton.styleFrom(
                backgroundColor: AdminTheme.orange,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(14),
                ),
              ),
              icon: const Icon(Icons.add),
              label: const Text(
                'Novo cupom',
                style: TextStyle(fontWeight: FontWeight.w800),
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              AdminFilterChip(
                label: 'Todos',
                selected: controller.filter == 'all',
                onTap: () => controller.setFilter('all'),
              ),
              AdminFilterChip(
                label: 'Ativos',
                selected: controller.filter == 'active',
                onTap: () => controller.setFilter('active'),
              ),
              AdminFilterChip(
                label: 'Inativos',
                selected: controller.filter == 'inactive',
                onTap: () => controller.setFilter('inactive'),
              ),
              AdminFilterChip(
                label: 'Expirados',
                selected: controller.filter == 'expired',
                onTap: () => controller.setFilter('expired'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: TextField(
            controller: _search,
            onChanged: controller.setQuery,
            decoration: InputDecoration(
              hintText: 'Buscar por código...',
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
  }

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<CouponsController>();
    return AdminScrollPage(
      title: 'Cupons',
      subtitle: 'Gerencie cupons de créditos e de desconto',
      onRefresh: () => controller.load(),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final wide = constraints.maxWidth >= kAdminDesktopBreakpoint;
          return _listPane(controller, wide: wide);
        },
      ),
    );
  }

  Widget _list(CouponsController controller, {required bool wide}) {
    final items = controller.visibleItems;
    if (controller.loading && controller.items.isEmpty) {
      return const StatusBody.loading(message: 'Carregando cupons...');
    }
    if (controller.error != null && controller.items.isEmpty) {
      return StatusBody.error(message: controller.error!, onRetry: controller.load);
    }
    if (items.isEmpty) {
      return const StatusBody.empty(
        title: 'Nenhum cupom',
        message: 'Crie um cupom de créditos ou de desconto na compra.',
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: wide
              ? CouponsTable(coupons: items)
              : Column(
                  children: [
                    for (final coupon in items) ...[
                      CouponMobileCard(coupon: coupon),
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
        CouponsPaginationBar(controller: controller),
      ],
    );
  }
}
