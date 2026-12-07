import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/config/api_config.dart';
import '../../core/network/api_client.dart';
import '../../core/router/admin_navigation.dart';
import '../../core/theme/admin_theme.dart';
import '../../core/widgets/status_body.dart';
import '../../data/admin_api.dart';
import '../../data/admin_venue_profile.dart';
import 'admin_venue_amenities.dart';
import 'admin_venue_categories.dart';
import 'pick_venue_image.dart';
import 'standard_profile_preview_panel.dart';
import 'venue_profile_hours.dart';

Future<void> openStandardProfileEditor(BuildContext context, String venueId) {
  return pushAdminPage<void>(
    context,
    location: '/contas/perfis-padrao/${Uri.encodeComponent(venueId)}',
    builder: (_) => StandardProfileEditorScreen(venueId: venueId),
  );
}

class StandardProfileEditorScreen extends StatefulWidget {
  const StandardProfileEditorScreen({super.key, required this.venueId});

  final String venueId;

  @override
  State<StandardProfileEditorScreen> createState() =>
      _StandardProfileEditorScreenState();
}

class _StandardProfileEditorScreenState extends State<StandardProfileEditorScreen> {
  final _name = TextEditingController();
  final _address = TextEditingController();
  final _city = TextEditingController();
  final _state = TextEditingController();
  final _instagram = TextEditingController();
  final _hours = GlobalKey<VenueHoursEditorState>();

  AdminVenueProfile? _profile;
  Map<String, dynamic> _hoursJson = const {};
  Map<String, bool> _amenities = {};
  List<String> _categories = [];
  String? _category;
  String? _logoUrl;
  String? _error;
  bool _loading = true;
  bool _saving = false;
  bool _publishing = false;
  var _published = false;

  @override
  void initState() {
    super.initState();
    for (final controller in [
      _name,
      _address,
      _city,
      _state,
      _instagram,
    ]) {
      controller.addListener(_onFormChanged);
    }
    _load();
  }

  @override
  void dispose() {
    for (final controller in [
      _name,
      _address,
      _city,
      _state,
      _instagram,
    ]) {
      controller
        ..removeListener(_onFormChanged)
        ..dispose();
    }
    super.dispose();
  }

  void _onFormChanged() {
    if (mounted) setState(() {});
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = context.read<AdminApi>();
      final profile = await api.venueProfile(widget.venueId);
      final categories = await api.listVenueCategories();
      if (!mounted) return;
      _apply(profile);
      setState(() {
        _categories = categories;
        _published = profile.standardProfileStatus == 'PUBLISHED';
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e is ApiException ? e.message : 'Não foi possível carregar.';
        _loading = false;
      });
    }
  }

  void _apply(AdminVenueProfile profile) {
    _profile = profile;
    _name.text = profile.name;
    _city.text = profile.city;
    _state.text = profile.state;
    _address.text = profile.contact('address');
    _instagram.text = profile.contact('instagram');
    _bindCategory(profile.category);
    _logoUrl = profile.logoUrl;
    _hoursJson = profile.hoursJson;
    _amenities = {
      for (final item in adminVenueAmenities)
        item.key: profile.contacts[item.key] == true,
    };
  }

  void _bindCategory(String? raw) {
    final label = categoryPickerLabel(raw, _categories);
    _category = label;
    final extra = label?.trim() ?? '';
    if (extra.isNotEmpty && !_categories.contains(extra)) {
      _categories = [..._categories, extra];
    }
  }

  List<String> get _categoryOptions => _categories;

  String? get _selectedCategory {
    final cat = _category?.trim();
    if (cat == null || cat.isEmpty) return null;
    return _categoryOptions.contains(cat) ? cat : null;
  }

  Map<String, dynamic> _buildContacts() {
    final contacts = <String, dynamic>{
      'address': _address.text.trim(),
      'instagram': _instagram.text.trim(),
    };
    for (final entry in _amenities.entries) {
      if (entry.value) contacts[entry.key] = true;
    }
    return contacts;
  }

  Map<String, dynamic> _previewHours() {
    return serializeVenueProfileHours(
      editor: _hours.currentState,
      loaded: _hoursJson,
    );
  }

  Future<void> _uploadLogo() async {
    final file = await pickVenueImage();
    if (file == null || !mounted) return;
    setState(() => _saving = true);
    try {
      final url = await context.read<AdminApi>().uploadMedia(
        bytes: file.bytes,
        filename: file.filename,
        mimeType: file.mimeType,
      );
      if (!mounted) return;
      setState(() => _logoUrl = url);
    } catch (e) {
      _toast(e is ApiException ? e.message : 'Falha ao enviar a logo.');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _save() async {
    final name = _name.text.trim();
    if (name.length < 2) {
      _toast('O nome precisa de pelo menos 2 caracteres.');
      return;
    }
    final city = _city.text.trim();
    final state = _state.text.trim().toUpperCase();
    if (city.isEmpty || state.length < 2) {
      _toast('Informe cidade e UF.');
      return;
    }
    final category = _category?.trim() ?? '';
    if (category.isEmpty) {
      _toast('Selecione a categoria.');
      return;
    }
    final hoursError = validateVenueProfileHours(
      editor: _hours.currentState,
      loaded: _hoursJson,
    );
    if (hoursError != null) {
      _toast(hoursError);
      return;
    }
    setState(() => _saving = true);
    try {
      final saved = await context.read<AdminApi>().saveVenueProfile(
        widget.venueId,
        {
          'name': name,
          'city': city,
          'state': state,
          'category': category,
          if (_logoUrl != null && _logoUrl!.isNotEmpty) 'logoUrl': _logoUrl,
          'contacts': _buildContacts(),
          'hoursJson': serializeVenueProfileHours(
            editor: _hours.currentState,
            loaded: _hoursJson,
          ),
        },
      );
      if (!mounted) return;
      _apply(saved);
      setState(() {});
      _toast('Perfil salvo');
    } catch (e) {
      _toast(e is ApiException ? e.message : 'Não foi possível salvar.');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _publish() async {
    setState(() => _publishing = true);
    try {
      await context.read<AdminApi>().publishStandardProfile(widget.venueId);
      if (!mounted) return;
      setState(() => _published = true);
      await _load();
      _toast('Perfil publicado');
    } on ApiException catch (e) {
      _toast(e.message);
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  Future<void> _unpublish() async {
    setState(() => _publishing = true);
    try {
      await context.read<AdminApi>().unpublishStandardProfile(widget.venueId);
      if (!mounted) return;
      setState(() => _published = false);
      _toast('Perfil retirado');
    } on ApiException catch (e) {
      _toast(e.message);
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  void _toast(String message) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  void _openPreview() {
    showStandardProfilePreviewDialog(
      context,
      name: _name.text.trim(),
      category: _category ?? '',
      city: _city.text.trim(),
      state: _state.text.trim(),
      address: _address.text.trim(),
      instagram: _instagram.text.trim(),
      logoUrl: _logoUrl,
      hoursJson: _previewHours(),
      amenityFlags: _amenities,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AdminTheme.pageBackground,
      appBar: AppBar(
        title: Text(_name.text.trim().isEmpty ? 'Perfil padrão' : _name.text.trim()),
        actions: [
          if (_published)
            TextButton(
              onPressed: _publishing ? null : _unpublish,
              child: const Text('Retirar'),
            )
          else
            FilledButton(
              onPressed: _publishing ? null : _publish,
              child: Text(_publishing ? '...' : 'Publicar'),
            ),
          const SizedBox(width: 8),
        ],
      ),
      body: _loading
          ? const StatusBody.loading()
          : _error != null
              ? StatusBody.error(message: _error!, onRetry: _load)
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: _formChildren(),
                ),
    );
  }

  List<Widget> _formChildren() {
    final missing = _profile?.missingForProfile ?? const <String>[];
    return [
        SizedBox(
          width: double.infinity,
          child: OutlinedButton.icon(
            onPressed: _openPreview,
            icon: const Icon(Icons.phone_iphone_outlined),
            label: const Text('Ver prévia no app'),
          ),
        ),
        const SizedBox(height: 12),
        AdminCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                missing.isEmpty
                    ? 'Pronto para publicar (campos mínimos).'
                    : 'Para publicar, complete:',
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
              if (missing.isNotEmpty)
                for (final gap in missing)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text('• $gap'),
                  ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        AdminCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: _name,
                decoration: const InputDecoration(labelText: 'Nome'),
              ),
              const SizedBox(height: 12),
              InputDecorator(
                decoration: const InputDecoration(
                  labelText: 'Categoria',
                  border: OutlineInputBorder(),
                ),
                child: DropdownButtonHideUnderline(
                  child: DropdownButton<String>(
                    key: ValueKey(_selectedCategory ?? 'category-empty'),
                    isExpanded: true,
                    hint: const Text('Selecione'),
                    value: _selectedCategory,
                    items: _categoryOptions
                        .map(
                          (item) => DropdownMenuItem(
                            value: item,
                            child: Text(item, overflow: TextOverflow.ellipsis),
                          ),
                        )
                        .toList(),
                    onChanged: (value) => setState(() => _category = value),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _address,
                decoration: const InputDecoration(labelText: 'Endereço (logradouro)'),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    flex: 3,
                    child: TextField(
                      controller: _city,
                      decoration: const InputDecoration(labelText: 'Cidade'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  SizedBox(
                    width: 72,
                    child: TextField(
                      controller: _state,
                      decoration: const InputDecoration(labelText: 'UF'),
                      textCapitalization: TextCapitalization.characters,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        AdminCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Logo (opcional)', style: TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              Row(
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: _logoUrl != null && _logoUrl!.isNotEmpty
                        ? Image.network(
                            ApiConfig.resolveMediaUrl(_logoUrl) ?? '',
                            width: 72,
                            height: 72,
                            fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) => const _LogoEmpty(),
                          )
                        : const _LogoEmpty(),
                  ),
                  const SizedBox(width: 12),
                  OutlinedButton(
                    onPressed: _saving ? null : _uploadLogo,
                    child: const Text('Enviar logo'),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        AdminCard(
          child: VenueHoursEditor(
            key: _hours,
            hoursJson: _hoursJson,
            onEdited: _onFormChanged,
          ),
        ),
        const SizedBox(height: 12),
        AdminCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Comodidades', style: TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: 4),
              const Text(
                'Marque tudo que o local oferece.',
                style: TextStyle(color: AdminTheme.textSecondary, fontSize: 13),
              ),
              const SizedBox(height: 8),
              Column(
                children: [
                  for (final item in adminVenueAmenities)
                    CheckboxListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 4),
                      dense: true,
                      controlAffinity: ListTileControlAffinity.leading,
                      title: Row(
                        children: [
                          Icon(item.icon, size: 20, color: AdminTheme.textSecondary),
                          const SizedBox(width: 10),
                          Expanded(child: Text(item.label)),
                        ],
                      ),
                      value: _amenities[item.key] == true,
                      onChanged: (value) {
                        setState(() => _amenities[item.key] = value == true);
                      },
                    ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _instagram,
                decoration: const InputDecoration(labelText: 'Instagram'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _saving ? null : _save,
          child: Text(_saving ? 'Salvando...' : 'Salvar alterações'),
        ),
        const SizedBox(height: 24),
      ];
  }
}

class _LogoEmpty extends StatelessWidget {
  const _LogoEmpty();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 72,
      height: 72,
      color: const Color(0xFFF0F0F3),
      alignment: Alignment.center,
      child: const Icon(Icons.storefront, color: Color(0xFF8B8B96)),
    );
  }
}