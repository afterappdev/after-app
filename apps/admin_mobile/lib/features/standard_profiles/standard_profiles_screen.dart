import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/theme/admin_theme.dart';
import '../../core/widgets/admin_layout.dart';
import '../../data/admin_api.dart';
import '../../data/admin_standard_venue.dart';
import 'standard_profile_edit_screen.dart';

enum _StandardVenueFilter { all, geoPending, hoursIncomplete }

class StandardProfilesScreen extends StatefulWidget {
  const StandardProfilesScreen({super.key});

  @override
  State<StandardProfilesScreen> createState() => _StandardProfilesScreenState();
}

class _StandardProfilesScreenState extends State<StandardProfilesScreen> {
  bool _loading = true;
  String? _error;
  List<AdminStandardVenue> _items = [];
  _StandardVenueFilter _filter = _StandardVenueFilter.all;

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
      final data = await context.read<AdminApi>().listStandardVenues();
      if (!mounted) return;
      setState(() {
        _items = data;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  List<AdminStandardVenue> get _filtered {
    return switch (_filter) {
      _StandardVenueFilter.all => _items,
      _StandardVenueFilter.geoPending =>
        _items.where((v) => v.geoPending).toList(),
      _StandardVenueFilter.hoursIncomplete =>
        _items.where((v) => v.hoursWeekGaps.isNotEmpty).toList(),
    };
  }

  @override
  Widget build(BuildContext context) {
    return AdminScrollPage(
      title: 'Perfis padrão',
      subtitle: 'Localização, horários e publicação de estabelecimentos STANDARD',
      onRefresh: _load,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: 8,
            children: [
              ChoiceChip(
                label: const Text('Todos'),
                selected: _filter == _StandardVenueFilter.all,
                onSelected: (_) =>
                    setState(() => _filter = _StandardVenueFilter.all),
              ),
              ChoiceChip(
                label: const Text('Localização pendente'),
                selected: _filter == _StandardVenueFilter.geoPending,
                onSelected: (_) =>
                    setState(() => _filter = _StandardVenueFilter.geoPending),
              ),
              ChoiceChip(
                label: const Text('Horários incompletos'),
                selected: _filter == _StandardVenueFilter.hoursIncomplete,
                onSelected: (_) => setState(
                  () => _filter = _StandardVenueFilter.hoursIncomplete,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (_loading)
            const Center(child: CircularProgressIndicator(color: AdminTheme.orange))
          else if (_error != null)
            Text(_error!, style: const TextStyle(color: AdminTheme.pink))
          else if (_filtered.isEmpty)
            const Text('Nenhum perfil neste filtro.')
          else
            ..._filtered.map((venue) {
              return Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  title: Text(venue.name),
                  subtitle: Text(
                    '${venue.city}, ${venue.state}\n'
                    '${venue.address ?? 'Sem endereço'}',
                  ),
                  isThreeLine: true,
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      if (venue.geoPending)
                        const Text(
                          'Geo pendente',
                          style: TextStyle(
                            color: AdminTheme.pink,
                            fontWeight: FontWeight.w600,
                            fontSize: 12,
                          ),
                        ),
                      if (venue.hoursWeekGaps.isNotEmpty)
                        Text(
                          '${venue.hoursWeekGaps.length} dia(s) incompletos',
                          style: const TextStyle(fontSize: 12),
                        ),
                    ],
                  ),
                  onTap: () async {
                    await Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) =>
                            StandardProfileEditScreen(venueId: venue.id),
                      ),
                    );
                    if (mounted) await _load();
                  },
                ),
              );
            }),
        ],
      ),
    );
  }
}
