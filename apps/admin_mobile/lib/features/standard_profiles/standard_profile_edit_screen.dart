import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:provider/provider.dart';

import '../../core/theme/admin_theme.dart';
import '../../data/admin_api.dart';
import '../../data/admin_standard_venue.dart';
import 'venue_hours.dart';
import 'venue_hours_editor.dart';

class StandardProfileEditScreen extends StatefulWidget {
  const StandardProfileEditScreen({super.key, required this.venueId});

  final String venueId;

  @override
  State<StandardProfileEditScreen> createState() =>
      _StandardProfileEditScreenState();
}

class _StandardProfileEditScreenState extends State<StandardProfileEditScreen> {
  final _map = MapController();
  bool _loading = true;
  String? _error;
  AdminVenueProfile? _profile;
  double? _lat;
  double? _lng;
  bool _coordsConfirmed = false;
  bool _savingCoords = false;
  bool _savingHours = false;
  HoursFormState _hoursForm = createDefaultHoursForm();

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
      final profile =
          await context.read<AdminApi>().getVenueProfile(widget.venueId);
      if (!mounted) return;
      setState(() {
        _profile = profile;
        _lat = profile.lat;
        _lng = profile.lng;
        _coordsConfirmed = profile.lat != null && profile.lng != null;
        _hoursForm = parseHoursForm(profile.hoursJson);
        _loading = false;
      });
      _moveMap();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  void _moveMap() {
    if (_lat == null || _lng == null) return;
    _map.move(LatLng(_lat!, _lng!), 16);
  }

  Future<void> _geocode() async {
    final profile = _profile;
    if (profile == null) return;
    final address = profile.contacts['address']?.toString() ?? '';
    if (address.trim().isEmpty) {
      _toast('Informe o endereço no perfil antes.');
      return;
    }
    try {
      final result = await context.read<AdminApi>().geocodeVenue(
        address: address,
        city: profile.city,
        state: profile.state,
      );
      if (!mounted) return;
      if (result['status'] != 'approved') {
        _toast(result['detail']?.toString() ?? 'Geocode não aprovado.');
        return;
      }
      final lat = (result['lat'] as num?)?.toDouble();
      final lng = (result['lng'] as num?)?.toDouble();
      if (lat == null || lng == null) {
        _toast('Geocode sem coordenadas.');
        return;
      }
      setState(() {
        _lat = lat;
        _lng = lng;
        _coordsConfirmed = false;
      });
      _moveMap();
      _toast('Ponto sugerido no mapa. Ajuste o pin e confirme.');
    } catch (e) {
      _toast(e.toString());
    }
  }

  Future<void> _saveCoords() async {
    if (_lat == null || _lng == null) {
      _toast('Defina latitude e longitude.');
      return;
    }
    setState(() => _savingCoords = true);
    try {
      await context.read<AdminApi>().saveVenueProfile(
        widget.venueId,
        lat: _lat,
        lng: _lng,
      );
      if (!mounted) return;
      setState(() {
        _coordsConfirmed = true;
        _savingCoords = false;
      });
      _toast('Localização confirmada e salva.');
      await _load();
    } catch (e) {
      if (!mounted) return;
      setState(() => _savingCoords = false);
      _toast(e.toString());
    }
  }

  Future<void> _saveHours() async {
    setState(() => _savingHours = true);
    try {
      await context.read<AdminApi>().saveVenueProfile(
        widget.venueId,
        hoursJson: buildHoursJson(_hoursForm),
      );
      if (!mounted) return;
      setState(() => _savingHours = false);
      _toast('Horários salvos.');
      await _load();
    } catch (e) {
      if (!mounted) return;
      setState(() => _savingHours = false);
      _toast(e.toString());
    }
  }

  void _toast(String message) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final profile = _profile;
    return Scaffold(
      backgroundColor: AdminTheme.pageBackground,
      appBar: AppBar(
        title: Text(profile?.name ?? 'Perfil padrão'),
        backgroundColor: Colors.white,
        foregroundColor: AdminTheme.textPrimary,
        elevation: 0,
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: AdminTheme.orange))
          : _error != null
              ? Center(child: Text(_error!))
              : SingleChildScrollView(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (profile?.geoPending == true)
                        _alert(
                          'Localização pendente: confirme o pin ou informe coordenadas manualmente.',
                          AdminTheme.pink,
                        ),
                      if (profile?.geoGeocodeFailed == true)
                        _alert(
                          'Último geocode automático falhou. Ajuste endereço ou pin manual.',
                          AdminTheme.orange,
                        ),
                      if ((profile?.hoursWeekGaps ?? []).isNotEmpty)
                        _alert(
                          'Horários incompletos:\n${profile!.hoursWeekGaps.join('\n')}',
                          AdminTheme.textSecondary,
                        ),
                      const Text(
                        'Horário de funcionamento',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 8),
                      VenueHoursEditor(
                        value: _hoursForm,
                        onChanged: (next) => setState(() => _hoursForm = next),
                      ),
                      const SizedBox(height: 12),
                      FilledButton.icon(
                        onPressed: _savingHours ? null : _saveHours,
                        style: FilledButton.styleFrom(
                          backgroundColor: AdminTheme.purple,
                        ),
                        icon: const Icon(Icons.schedule),
                        label: Text(
                          _savingHours ? 'Salvando horários…' : 'Salvar horários',
                        ),
                      ),
                      const SizedBox(height: 24),
                      Text(
                        profile?.contacts['address']?.toString() ?? 'Sem endereço',
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: _geocode,
                              icon: const Icon(Icons.place_outlined),
                              label: const Text('Localizar endereço'),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: FilledButton.icon(
                              onPressed: _savingCoords ? null : _saveCoords,
                              style: FilledButton.styleFrom(
                                backgroundColor: AdminTheme.orange,
                              ),
                              icon: const Icon(Icons.check),
                              label: Text(
                                _coordsConfirmed
                                    ? 'Salvar localização'
                                    : 'Confirmar localização',
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      SizedBox(
                        height: 320,
                        child: ClipRRect(
                          borderRadius: BorderRadius.circular(12),
                          child: FlutterMap(
                            mapController: _map,
                            options: MapOptions(
                              initialCenter: LatLng(_lat ?? -20.8116, _lng ?? -49.3758),
                              initialZoom: _lat != null ? 16 : 12,
                              onTap: (_, point) {
                                setState(() {
                                  _lat = point.latitude;
                                  _lng = point.longitude;
                                  _coordsConfirmed = false;
                                });
                              },
                            ),
                            children: [
                              TileLayer(
                                urlTemplate:
                                    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                                userAgentPackageName: 'com.after.admin',
                              ),
                              if (_lat != null && _lng != null)
                                MarkerLayer(
                                  markers: [
                                    Marker(
                                      point: LatLng(_lat!, _lng!),
                                      width: 40,
                                      height: 40,
                                      child: const Icon(
                                        Icons.location_on,
                                        color: AdminTheme.orange,
                                        size: 40,
                                      ),
                                    ),
                                  ],
                                ),
                            ],
                          ),
                        ),
                      ),
                      const Padding(
                        padding: EdgeInsets.only(top: 6),
                        child: Text(
                          '© OpenStreetMap contributors',
                          style: TextStyle(
                            fontSize: 11,
                            color: AdminTheme.muted,
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: TextFormField(
                              initialValue: _lat?.toStringAsFixed(6) ?? '',
                              decoration: const InputDecoration(
                                labelText: 'Latitude',
                                border: OutlineInputBorder(),
                              ),
                              onChanged: (v) {
                                _lat = double.tryParse(v.replaceAll(',', '.'));
                                _coordsConfirmed = false;
                              },
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: TextFormField(
                              initialValue: _lng?.toStringAsFixed(6) ?? '',
                              decoration: const InputDecoration(
                                labelText: 'Longitude',
                                border: OutlineInputBorder(),
                              ),
                              onChanged: (v) {
                                _lng = double.tryParse(v.replaceAll(',', '.'));
                                _coordsConfirmed = false;
                              },
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
    );
  }

  Widget _alert(String text, Color color) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Text(text, style: TextStyle(color: color, fontSize: 13)),
    );
  }
}
