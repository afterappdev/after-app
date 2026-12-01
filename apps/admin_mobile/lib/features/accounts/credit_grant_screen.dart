import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

import '../../core/theme/admin_theme.dart';
import '../../core/widgets/admin_layout.dart';
import '../../data/admin_api.dart';
import '../../data/admin_credit_grant.dart';

class CreditGrantScreen extends StatefulWidget {
  const CreditGrantScreen({super.key, this.initialVenueId});

  final String? initialVenueId;

  @override
  State<CreditGrantScreen> createState() => _CreditGrantScreenState();
}

class _CreditGrantScreenState extends State<CreditGrantScreen> {
  final _search = TextEditingController();
  final _common = TextEditingController(text: '0');
  final _vip = TextEditingController(text: '0');
  final _reason = TextEditingController();

  AdminCreditGrantVenueOption? _selected;
  List<AdminCreditGrantVenueOption> _results = [];
  bool _loadingVenues = false;
  bool _submitting = false;
  String? _error;
  String? _pendingIdempotencyKey;

  @override
  void initState() {
    super.initState();
    if (widget.initialVenueId != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _loadVenue(widget.initialVenueId!));
    }
  }

  @override
  void dispose() {
    _search.dispose();
    _common.dispose();
    _vip.dispose();
    _reason.dispose();
    super.dispose();
  }

  Future<void> _loadVenue(String venueId) async {
    final api = context.read<AdminApi>();
    setState(() {
      _loadingVenues = true;
      _error = null;
    });
    try {
      final venue = await api.creditGrantVenueWallet(venueId);
      if (!mounted) return;
      setState(() {
        _selected = venue;
        _loadingVenues = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loadingVenues = false;
      });
    }
  }

  Future<void> _runVenueSearch() async {
    final api = context.read<AdminApi>();
    final q = _search.text.trim();
    setState(() {
      _loadingVenues = true;
      _error = null;
    });
    try {
      final page = await api.searchCreditGrantVenues(query: q, limit: 30);
      if (!mounted) return;
      setState(() {
        _results = page.items;
        _loadingVenues = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loadingVenues = false;
      });
    }
  }

  Future<void> _confirmAndSubmit() async {
    final venue = _selected;
    if (venue == null) {
      setState(() => _error = 'Selecione um estabelecimento.');
      return;
    }
    final common = int.tryParse(_common.text.trim()) ?? -1;
    final vip = int.tryParse(_vip.text.trim()) ?? -1;
    final reason = _reason.text.trim();
    if (common < 0 || vip < 0) {
      setState(() => _error = 'Quantidades inválidas.');
      return;
    }
    if (common + vip < 1) {
      setState(() => _error = 'Informe ao menos um crédito.');
      return;
    }
    if (reason.length < 3) {
      setState(() => _error = 'Informe o motivo (mínimo 3 caracteres).');
      return;
    }
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Confirmar concessão'),
        content: Text(
          '${venue.venueName}\n'
          'Comum: +$common (saldo ${venue.balance} → ${venue.balance + common})\n'
          'VIP: +$vip (saldo ${venue.vipBalance} → ${venue.vipBalance + vip})\n\n'
          'Motivo: $reason',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancelar')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Conceder')),
        ],
      ),
    );
    if (ok != true || !mounted) return;

    final api = context.read<AdminApi>();
    final idempotencyKey = _pendingIdempotencyKey ??=
        'admin-${DateTime.now().millisecondsSinceEpoch}-${Random().nextInt(1 << 30)}';
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final result = await api.createCreditGrant(
        venueId: venue.venueId,
        commonCredits: common,
        vipCredits: vip,
        reason: reason,
        idempotencyKey: idempotencyKey,
      );
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _selected = AdminCreditGrantVenueOption(
          venueId: venue.venueId,
          venueName: venue.venueName,
          city: venue.city,
          state: venue.state,
          balance: result.balanceAfter,
          vipBalance: result.vipBalanceAfter,
        );
      });
      _pendingIdempotencyKey = null;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            result.replayed
                ? 'Operação já havia sido registrada (idempotência).'
                : 'Créditos concedidos com sucesso.',
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _error = error.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final selected = _selected;
    return AdminScrollPage(
      title: 'Conceder créditos',
      subtitle: 'Concessão administrativa gratuita (sem venda)',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _search,
                    decoration: const InputDecoration(
                      labelText: 'Buscar estabelecimento',
                      hintText: 'Nome, cidade ou documento',
                    ),
                    onSubmitted: (_) => _runVenueSearch(),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton.filled(
                  onPressed: _loadingVenues ? null : _runVenueSearch,
                  icon: const Icon(Icons.search),
                ),
              ],
            ),
          ),
          if (_loadingVenues) const LinearProgressIndicator(minHeight: 2),
          if (_results.isNotEmpty)
            ..._results.map(
              (v) => ListTile(
                title: Text(v.venueName),
                subtitle: Text('${v.city}/${v.state}'),
                trailing: Text(
                  '${v.balance} · ${v.vipBalance} VIP',
                  style: const TextStyle(fontSize: 12),
                ),
                selected: selected?.venueId == v.venueId,
                onTap: () => setState(() {
                  _selected = v;
                  _pendingIdempotencyKey = null;
                }),
              ),
            ),
          if (selected != null) ...[
            const SizedBox(height: 12),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        selected.venueName,
                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
                      ),
                      Text('${selected.city}/${selected.state}'),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          _BalanceChip(
                            label: 'Comum',
                            value: selected.balance,
                            color: AdminTheme.orange,
                          ),
                          const SizedBox(width: 12),
                          _BalanceChip(
                            label: 'VIP',
                            value: selected.vipBalance,
                            color: AdminTheme.purple,
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _common,
                    keyboardType: TextInputType.number,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    decoration: const InputDecoration(labelText: 'Créditos comuns'),
                    onChanged: (_) => _pendingIdempotencyKey = null,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    controller: _vip,
                    keyboardType: TextInputType.number,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    decoration: const InputDecoration(labelText: 'Créditos VIP'),
                    onChanged: (_) => _pendingIdempotencyKey = null,
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
            child: TextField(
              controller: _reason,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Motivo (obrigatório)',
                alignLabelWithHint: true,
              ),
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.all(20),
              child: Text(_error!, style: const TextStyle(color: AdminTheme.pink)),
            ),
          Padding(
            padding: const EdgeInsets.all(20),
            child: FilledButton(
              onPressed: _submitting ? null : _confirmAndSubmit,
              child: _submitting
                  ? const SizedBox(
                      height: 22,
                      width: 22,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Text('Revisar e conceder'),
            ),
          ),
        ],
      ),
    );
  }
}

class _BalanceChip extends StatelessWidget {
  const _BalanceChip({
    required this.label,
    required this.value,
    required this.color,
  });

  final String label;
  final int value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final fmt = NumberFormat.decimalPattern('pt_BR');
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        border: Border.all(color: color.withValues(alpha: 0.35)),
        borderRadius: BorderRadius.circular(12),
        color: color.withValues(alpha: 0.08),
      ),
      child: Text(
        '$label: ${fmt.format(value)}',
        style: TextStyle(fontWeight: FontWeight.w700, color: color),
      ),
    );
  }
}