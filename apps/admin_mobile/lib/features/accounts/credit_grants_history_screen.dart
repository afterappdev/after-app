import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../core/theme/admin_theme.dart';
import '../../core/widgets/admin_layout.dart';
import '../../data/admin_api.dart';
import '../../data/admin_credit_grant.dart';

class CreditGrantsHistoryScreen extends StatefulWidget {
  const CreditGrantsHistoryScreen({super.key});

  @override
  State<CreditGrantsHistoryScreen> createState() => _CreditGrantsHistoryScreenState();
}

class _CreditGrantsHistoryScreenState extends State<CreditGrantsHistoryScreen> {
  AdminCreditGrantHistory? _data;
  bool _loading = true;
  String? _error;
  String _creditKind = 'ANY';
  int _page = 1;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load({int page = 1}) async {
    final api = context.read<AdminApi>();
    setState(() {
      _loading = true;
      _error = null;
      _page = page;
    });
    try {
      final data = await api.creditGrants(
        page: page,
        limit: 25,
        creditKind: _creditKind == 'ANY' ? null : _creditKind,
      );
      if (!mounted) return;
      setState(() {
        _data = data;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    final dateFmt = DateFormat('dd/MM/yyyy HH:mm', 'pt_BR');
    final numFmt = NumberFormat.decimalPattern('pt_BR');
    return AdminScrollPage(
      title: 'Histórico de concessões',
      subtitle: 'Somente concessões administrativas (sem vendas)',
      leading: const AdminSubpageBackButton(),
      disableHeaderTextSelection: true,
      onRefresh: () => _load(page: _page),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AdminFilterChipRow(
            children: [
              AdminFilterChip(
                label: 'Todos',
                selected: _creditKind == 'ANY',
                onTap: () {
                  setState(() => _creditKind = 'ANY');
                  _load();
                },
              ),
              AdminFilterChip(
                label: 'Comum',
                selected: _creditKind == 'COMMON',
                onTap: () {
                  setState(() => _creditKind = 'COMMON');
                  _load();
                },
              ),
              AdminFilterChip(
                label: 'VIP',
                selected: _creditKind == 'VIP',
                onTap: () {
                  setState(() => _creditKind = 'VIP');
                  _load();
                },
              ),
            ],
          ),
          if (_loading) const LinearProgressIndicator(minHeight: 2),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.all(20),
              child: Text(_error!, style: const TextStyle(color: AdminTheme.pink)),
            ),
          if (data != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 12),
              child: SelectionContainer.disabled(
                child: Row(
                  children: [
                    Text(
                      'Totais filtrados',
                      style: const TextStyle(
                        fontFamily: AdminTheme.fontFamily,
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: AdminTheme.textSecondary,
                        decoration: TextDecoration.none,
                      ),
                    ),
                    const SizedBox(width: 10),
                    _TotalsPill(
                      label: 'Comum',
                      value: numFmt.format(data.totalCommonCredits),
                      color: AdminTheme.orange,
                    ),
                    const SizedBox(width: 8),
                    _TotalsPill(
                      label: 'VIP',
                      value: numFmt.format(data.totalVipCredits),
                      color: AdminTheme.purple,
                    ),
                  ],
                ),
              ),
            ),
          if (data != null)
            ...data.page.items.map((item) => _GrantTile(item: item, dateFmt: dateFmt, numFmt: numFmt)),
          if (data != null && data.page.hasMore)
            TextButton(
              onPressed: _loading ? null : () => _load(page: _page + 1),
              child: const Text('Carregar mais'),
            ),
        ],
      ),
    );
  }
}

class _GrantTile extends StatelessWidget {
  const _GrantTile({
    required this.item,
    required this.dateFmt,
    required this.numFmt,
  });

  final AdminCreditGrantRecord item;
  final DateFormat dateFmt;
  final NumberFormat numFmt;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 20, vertical: 6),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              item.venueName,
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
            Text('${item.venueCity}/${item.venueState} · ${item.adminName}'),
            const SizedBox(height: 6),
            Wrap(
              spacing: 8,
              children: [
                if (item.commonCredits > 0)
                  _Pill(
                    label: '+${numFmt.format(item.commonCredits)} comum',
                    color: AdminTheme.orange,
                  ),
                if (item.vipCredits > 0)
                  _Pill(
                    label: '+${numFmt.format(item.vipCredits)} VIP',
                    color: AdminTheme.purple,
                  ),
              ],
            ),
            const SizedBox(height: 6),
            Text(item.reason),
            const SizedBox(height: 4),
            Text(
              item.createdAt == null ? '—' : dateFmt.format(item.createdAt!.toLocal()),
              style: const TextStyle(fontSize: 12, color: AdminTheme.textSecondary),
            ),
          ],
        ),
      ),
    );
  }
}

class _TotalsPill extends StatelessWidget {
  const _TotalsPill({
    required this.label,
    required this.value,
    required this.color,
  });

  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: color.withValues(alpha: 0.25)),
      ),
      child: Text(
        '$label: $value',
        style: TextStyle(
          fontFamily: AdminTheme.fontFamily,
          fontSize: 13,
          fontWeight: FontWeight.w700,
          color: color,
          decoration: TextDecoration.none,
        ),
      ),
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill({required this.label, required this.color});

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
      child: Text(label, style: TextStyle(fontWeight: FontWeight.w700, color: color)),
    );
  }
}