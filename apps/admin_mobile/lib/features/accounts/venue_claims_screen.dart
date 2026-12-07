import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../core/theme/admin_theme.dart';
import '../../core/network/api_client.dart';
import '../../data/admin_api.dart';

class VenueClaimsScreen extends StatefulWidget {
  const VenueClaimsScreen({super.key});

  @override
  State<VenueClaimsScreen> createState() => _VenueClaimsScreenState();
}

class _VenueClaimsScreenState extends State<VenueClaimsScreen> {
  var _loading = true;
  List<Map<String, dynamic>> _items = [];
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await context.read<AdminApi>().listVenueClaims();
      if (!mounted) return;
      setState(() {
        _items = rows;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        _loading = false;
      });
    }
  }

  Future<void> _reject(String claimId) async {
    try {
      await context.read<AdminApi>().rejectVenueClaim(claimId);
      await _load();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  Future<void> _approve(String claimId, String defaultEmail) async {
    try {
      final result = await context.read<AdminApi>().approveVenueClaim(claimId);
      if (!mounted) return;
      final inviteUrl = result['inviteUrl']?.toString() ?? '';
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Convite gerado'),
          content: SelectableText(
            inviteUrl.isEmpty
                ? 'Convite criado (sem URL retornada).'
                : 'Link (72h):\n\n$inviteUrl',
          ),
          actions: [
            if (inviteUrl.isNotEmpty)
              TextButton(
                onPressed: () {
                  Clipboard.setData(ClipboardData(text: inviteUrl));
                  Navigator.pop(ctx);
                },
                child: const Text('Copiar link'),
              ),
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Fechar')),
          ],
        ),
      );
      await _load();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  Future<void> _revoke(String claimId) async {
    try {
      await context.read<AdminApi>().revokeVenueClaimInvite(claimId);
      await _load();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AdminTheme.pageBackground,
      appBar: AppBar(
        title: const Text('Reivindicações'),
        backgroundColor: Colors.white,
        foregroundColor: AdminTheme.textPrimary,
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!))
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      final item = _items[index];
                      final venue = item['venue'] as Map<String, dynamic>? ?? {};
                      final id = item['id']?.toString() ?? '';
                      final status = item['status']?.toString() ?? '';
                      final email = item['email']?.toString() ?? '';
                      return Card(
                        child: ListTile(
                          title: Text(venue['name']?.toString() ?? 'Local'),
                          subtitle: Text(
                            'Protocolo: ${item['protocol']}\n'
                            '${item['requesterName']} · $email\n'
                            'Status: $status',
                          ),
                          isThreeLine: true,
                          trailing: _trailingActions(status, id, email),
                        ),
                      );
                    },
                  ),
                ),
    );
  }

  Widget? _trailingActions(String status, String id, String email) {
    if (status == 'RECEIVED' || status == 'INVITE_EXPIRED') {
      return Wrap(
        spacing: 4,
        children: [
          TextButton(onPressed: () => _approve(id, email), child: const Text('Aprovar')),
          TextButton(onPressed: () => _reject(id), child: const Text('Recusar')),
        ],
      );
    }
    if (status == 'INVITE_SENT') {
      return Wrap(
        spacing: 4,
        children: [
          TextButton(onPressed: () => _approve(id, email), child: const Text('Reemitir')),
          TextButton(onPressed: () => _revoke(id), child: const Text('Revogar')),
        ],
      );
    }
    return null;
  }
}