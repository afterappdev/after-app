import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/theme/admin_theme.dart';
import '../../core/network/api_client.dart';
import '../../data/admin_api.dart';
import 'standard_profile_create_dialog.dart';
import 'standard_profile_editor_screen.dart';

class StandardProfilesScreen extends StatefulWidget {
  const StandardProfilesScreen({super.key});

  @override
  State<StandardProfilesScreen> createState() => _StandardProfilesScreenState();
}

class _StandardProfilesScreenState extends State<StandardProfilesScreen> {
  var _loading = true;
  var _busy = false;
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
      final rows = await context.read<AdminApi>().listStandardProfiles();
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

  Future<void> _publish(String venueId) async {
    setState(() => _busy = true);
    try {
      await context.read<AdminApi>().publishStandardProfile(venueId);
      await _load();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _unpublish(String venueId) async {
    setState(() => _busy = true);
    try {
      await context.read<AdminApi>().unpublishStandardProfile(venueId);
      await _load();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _create() async {
    final draft = await showStandardProfileCreateDialog(context);
    if (draft == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final created = await context.read<AdminApi>().createStandardProfile({
        'name': draft.name,
        'city': draft.city,
        'state': draft.state,
        'category': draft.category,
        'contacts': {'address': draft.address},
        'hoursJson': {
          'mon': {'closed': false, 'periods': [{'open': '18:00', 'close': '02:00'}]},
        },
      });
      final venueId = created['id']?.toString();
      await _load();
      if (venueId != null && venueId.isNotEmpty && mounted) {
        await openStandardProfileEditor(context, venueId);
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AdminTheme.pageBackground,
      appBar: AppBar(
        title: const Text('Perfis padrão'),
        backgroundColor: Colors.white,
        foregroundColor: AdminTheme.textPrimary,
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _busy ? null : _create,
        label: const Text('Novo perfil padrão'),
        icon: const Icon(Icons.add),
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
                      final id = item['id']?.toString() ?? '';
                      final status = item['standardProfileStatus']?.toString() ?? 'DRAFT';
                      final published = status == 'PUBLISHED';
                      final missing = (item['missingForPublish'] as List<dynamic>?) ?? [];
                      return Card(
                        clipBehavior: Clip.antiAlias,
                        child: InkWell(
                          onTap: _busy ? null : () => openStandardProfileEditor(context, id),
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  item['name']?.toString() ?? '—',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                    fontSize: 16,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  '${item['city'] ?? ''}, ${item['state'] ?? ''}',
                                  style: const TextStyle(color: AdminTheme.textSecondary),
                                ),
                                if ((item['category']?.toString() ?? '').isNotEmpty)
                                  Padding(
                                    padding: const EdgeInsets.only(top: 4),
                                    child: Text(item['category'].toString()),
                                  ),
                                const SizedBox(height: 6),
                                Text(
                                  published ? 'Publicado' : 'Rascunho'
                                  '${missing.isNotEmpty ? ' · Pendências: ${missing.join(', ')}' : ''}',
                                ),
                                const SizedBox(height: 12),
                                Align(
                                  alignment: Alignment.centerRight,
                                  child: published
                                      ? TextButton(
                                          onPressed: _busy
                                              ? null
                                              : () => _unpublish(id),
                                          child: const Text('Retirar'),
                                        )
                                      : FilledButton(
                                          onPressed: _busy ? null : () => _publish(id),
                                          child: const Text('Publicar'),
                                        ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
    );
  }
}