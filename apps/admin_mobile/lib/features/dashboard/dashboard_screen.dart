import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/widgets/admin_layout.dart';
import '../../core/widgets/status_body.dart';
import 'dashboard_controller.dart';
import 'dashboard_overview.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      context.read<DashboardController>().load();
    });
  }

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<DashboardController>();
    if (controller.loading && controller.data == null) {
      return const StatusBody.loading(message: 'Carregando o painel...');
    }
    if (controller.error != null && controller.data == null) {
      return StatusBody.error(
        message: controller.error!,
        onRetry: controller.load,
      );
    }
    final data = controller.data;
    if (data == null) return const StatusBody.loading();

    return AdminScrollPage(
      title: 'Dashboard',
      subtitle: 'Visão geral do After',
      onRefresh: () => controller.load(silent: true),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final wide = constraints.maxWidth >= 960;
          final compact = constraints.maxWidth < 560;
          final pad = wide ? 28.0 : 20.0;
          return Padding(
            padding: EdgeInsets.symmetric(horizontal: pad),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (!wide) ...[
                  const Center(
                    child: AdminBrandMark(
                      logoHeight: 54,
                      adminFontSize: 15,
                      alignment: CrossAxisAlignment.center,
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
                DashboardOverview(
                  data: data,
                  wide: wide,
                  compact: compact,
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
