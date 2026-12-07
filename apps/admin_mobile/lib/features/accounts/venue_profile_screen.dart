import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/network/api_client.dart';
import '../../core/router/admin_navigation.dart';
import '../../core/theme/admin_theme.dart';
import '../../core/widgets/status_body.dart';
import '../../data/admin_api.dart';
import '../../data/admin_venue_profile.dart';
import 'admin_venue_categories.dart';
import 'pick_venue_image.dart';
import 'venue_profile_hours.dart';

Future<void> openAdminVenueProfile(BuildContext context, String venueId) {
  return pushAdminPage<void>(
    context,
    location: '/contas/perfil/${Uri.encodeComponent(venueId)}',
    builder: (_) => VenueProfileScreen(venueId: venueId),
  );
}

class VenueProfileScreen extends StatefulWidget {
  const VenueProfileScreen({super.key, required this.venueId});

  final String venueId;

  @override
  State<VenueProfileScreen> createState() => _VenueProfileScreenState();
}

class _VenueProfileScreenState extends State<VenueProfileScreen> {
  final _name = TextEditingController();
  final _address = TextEditingController();
  final _city = TextEditingController();
  final _state = TextEditingController();
  final _phone = TextEditingController();
  final _whatsapp = TextEditingController();
  final _instagram = TextEditingController();
  final _menuUrl = TextEditingController();
  final _hours = GlobalKey<VenueHoursEditorState>();

  AdminVenueProfile? _profile;
  Map<String, dynamic> _hoursJson = const {};
  List<AdminVenuePhoto> _photos = const [];
  List<String> _categories = const [];
  String? _category;
  String? _logoUrl;
  String? _coverUrl;
  String? _error;
  bool _loading = true;
  bool _loadingCategories = false;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _name.dispose();
    _address.dispose();
    _city.dispose();
    _state.dispose();
    _phone.dispose();
    _whatsapp.dispose();
    _instagram.dispose();
    _menuUrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = context.read<AdminApi>();
      final profile = await api.venueProfile(widget.venueId);
      if (!mounted) return;
      _apply(profile);
      setState(() => _loadingCategories = true);
      final categories = await api.listVenueCategories();
      if (!mounted) return;
      _bindCategory(profile.category, categories);
      setState(() {
        _categories = categories;
        _loadingCategories = false;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e is ApiException ? e.message : 'Não foi possível carregar o perfil.';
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
    _phone.text = profile.contact('phone');
    _whatsapp.text = profile.contact('whatsapp');
    _instagram.text = profile.contact('instagram');
    _menuUrl.text = profile.menuUrl ?? '';
    _logoUrl = profile.logoUrl;
    _coverUrl = profile.coverUrl;
    _hoursJson = profile.hoursJson;
    _photos = profile.photos;
  }

  void _bindCategory(String? raw, List<String> catalog) {
    final label = categoryPickerLabel(raw, catalog);
    _category = label;
    final extra = label?.trim() ?? '';
    if (extra.isNotEmpty && !catalog.contains(extra)) {
      _categories = [...catalog, extra];
    }
  }

  String? get _selectedCategory {
    final cat = _category?.trim();
    if (cat == null || cat.isEmpty) return null;
    return _categories.contains(cat) ? cat : null;
  }

  Future<String?> _pickAndUpload() async {
    final file = await pickVenueImage();
    if (file == null || !mounted) return null;
    setState(() => _saving = true);
    return context.read<AdminApi>().uploadMedia(
      bytes: file.bytes,
      filename: file.filename,
      mimeType: file.mimeType,
    );
  }

  Future<void> _uploadLogo() async {
    await _uploadInto((url) => _logoUrl = url);
  }

  Future<void> _uploadCover() async {
    await _uploadInto((url) => _coverUrl = url);
  }

  Future<void> _uploadInto(void Function(String url) assign) async {
    try {
      final url = await _pickAndUpload();
      if (url == null || !mounted) return;
      setState(() => assign(url));
    } catch (e) {
      _toast(_errorText(e, 'Não foi possível enviar a imagem.'));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _addPhoto(String kind) async {
    try {
      final url = await _pickAndUpload();
      if (url == null || !mounted) return;
      final photo = await context.read<AdminApi>().addVenuePhoto(
        widget.venueId,
        url: url,
        kind: kind,
      );
      if (!mounted) return;
      setState(() => _photos = [..._photos, photo]);
      _toast('Foto adicionada');
    } catch (e) {
      _toast(_errorText(e, 'Não foi possível adicionar a foto.'));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _removePhoto(AdminVenuePhoto photo) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Remover foto?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancelar'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Remover'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _saving = true);
    try {
      await context.read<AdminApi>().removeVenuePhoto(widget.venueId, photo.id);
      if (!mounted) return;
      setState(() => _photos = _photos.where((item) => item.id != photo.id).toList());
    } catch (e) {
      _toast(_errorText(e, 'Não foi possível remover a foto.'));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _save() async {
    final name = _name.text.trim();
    if (name.length < 2) {
      _toast('O nome do estabelecimento precisa de pelo menos 2 caracteres.');
      return;
    }
    final city = _city.text.trim();
    final state = _state.text.trim().toUpperCase();
    if (city.isEmpty || state.length < 2) {
      _toast('Informe a cidade e a UF.');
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
    final category = _category?.trim() ?? '';
    if (category.isEmpty) {
      _toast('Selecione a categoria.');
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
          if (_coverUrl != null && _coverUrl!.isNotEmpty) 'coverUrl': _coverUrl,
          'contacts': {
            'phone': _phone.text.trim(),
            'whatsapp': _whatsapp.text.trim(),
            'instagram': _instagram.text.trim(),
            'address': _address.text.trim(),
          },
          'hoursJson': serializeVenueProfileHours(
            editor: _hours.currentState,
            loaded: _hoursJson,
          ),
          'menuUrl': _menuUrl.text.trim(),
        },
      );
      if (!mounted) return;
      setState(() {
        _apply(saved);
      });
      _toast('Perfil público salvo');
    } catch (e) {
      _toast(_errorText(e, 'Não foi possível salvar o perfil.'));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  String _errorText(Object error, String fallback) {
    return error is ApiException ? error.message : fallback;
  }

  void _toast(String message) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AdminTheme.pageBackground,
      appBar: AppBar(title: const Text('Perfil público')),
      body: _loading
          ? const StatusBody.loading()
          : _error != null
          ? StatusBody.error(message: _error!, onRetry: _load)
          : _form(),
    );
  }

  Widget _form() {
    final missing = _profile?.missingForProfile ?? const <String>[];
    final gallery = _photos.where((photo) => photo.kind != 'MENU').toList();
    final menu = _photos.where((photo) => photo.kind == 'MENU').toList();
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 720),
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            AdminCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    missing.isEmpty
                        ? 'Perfil público completo.'
                        : 'Ainda falta para o perfil aparecer nas buscas:',
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                  if (missing.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    for (final gap in missing)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Text('• $gap'),
                      ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 12),
            AdminCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  TextField(
                    key: const Key('venue-profile-name'),
                    controller: _name,
                    decoration: const InputDecoration(labelText: 'Nome'),
                  ),
                  const SizedBox(height: 12),
                  InputDecorator(
                    decoration: const InputDecoration(
                      labelText: 'Categoria',
                      border: OutlineInputBorder(),
                    ),
                    child: _loadingCategories
                        ? const Padding(
                            padding: EdgeInsets.symmetric(vertical: 4),
                            child: LinearProgressIndicator(minHeight: 2),
                          )
                        : DropdownButtonHideUnderline(
                            child: DropdownButton<String>(
                              key: ValueKey(_selectedCategory ?? 'category-empty'),
                              isExpanded: true,
                              hint: const Text('Selecione'),
                              value: _selectedCategory,
                              items: _categories
                                  .map(
                                    (item) => DropdownMenuItem(
                                      value: item,
                                      child: Text(
                                        item,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                  )
                                  .toList(),
                              onChanged: _saving
                                  ? null
                                  : (value) => setState(() => _category = value),
                            ),
                          ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    key: const Key('venue-profile-address'),
                    controller: _address,
                    decoration: const InputDecoration(labelText: 'Endereço'),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          key: const Key('venue-profile-city'),
                          controller: _city,
                          decoration: const InputDecoration(labelText: 'Cidade'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      SizedBox(
                        width: 96,
                        child: TextField(
                          key: const Key('venue-profile-state'),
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
                  const Text('Logo e capa', style: TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      _ImageSlot(
                        label: 'Logo',
                        url: _logoUrl,
                        onPressed: _saving ? null : _uploadLogo,
                      ),
                      const SizedBox(width: 12),
                      _ImageSlot(
                        label: 'Capa',
                        url: _coverUrl,
                        wide: true,
                        onPressed: _saving ? null : _uploadCover,
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            AdminCard(
              child: VenueHoursEditor(key: _hours, hoursJson: _hoursJson),
            ),
            const SizedBox(height: 12),
            _PhotoSection(
              title: 'Fotos',
              photos: gallery,
              enabled: !_saving,
              onAdd: () => _addPhoto('GALLERY'),
              onRemove: _removePhoto,
            ),
            const SizedBox(height: 12),
            AdminCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Cardápio', style: TextStyle(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 12),
                  TextField(
                    key: const Key('venue-profile-menu'),
                    controller: _menuUrl,
                    decoration: const InputDecoration(
                      labelText: 'Link do cardápio',
                      hintText: 'https://',
                    ),
                    keyboardType: TextInputType.url,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            _PhotoSection(
              title: 'Fotos do cardápio',
              photos: menu,
              enabled: !_saving,
              onAdd: () => _addPhoto('MENU'),
              onRemove: _removePhoto,
            ),
            const SizedBox(height: 12),
            AdminCard(
              child: Column(
                children: [
                  TextField(
                    key: const Key('venue-profile-phone'),
                    controller: _phone,
                    decoration: const InputDecoration(labelText: 'Telefone'),
                    keyboardType: TextInputType.phone,
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    key: const Key('venue-profile-whatsapp'),
                    controller: _whatsapp,
                    decoration: const InputDecoration(labelText: 'WhatsApp'),
                    keyboardType: TextInputType.phone,
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    key: const Key('venue-profile-instagram'),
                    controller: _instagram,
                    decoration: const InputDecoration(labelText: 'Instagram'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            FilledButton(
              key: const Key('venue-profile-save'),
              onPressed: _saving ? null : _save,
              child: Text(_saving ? 'Salvando...' : 'Salvar perfil'),
            ),
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }
}

class _ImageSlot extends StatelessWidget {
  const _ImageSlot({
    required this.label,
    required this.url,
    required this.onPressed,
    this.wide = false,
  });

  final String label;
  final String? url;
  final VoidCallback? onPressed;
  final bool wide;

  @override
  Widget build(BuildContext context) {
    final imageUrl = url?.trim();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: wide ? 160 : 72,
          height: 72,
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            color: AdminTheme.sageSoft,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AdminTheme.border),
          ),
          child: imageUrl != null && imageUrl.isNotEmpty
              ? Image.network(imageUrl, fit: BoxFit.cover)
              : const Icon(Icons.image_outlined),
        ),
        TextButton(onPressed: onPressed, child: Text(label)),
      ],
    );
  }
}

class _PhotoSection extends StatelessWidget {
  const _PhotoSection({
    required this.title,
    required this.photos,
    required this.enabled,
    required this.onAdd,
    required this.onRemove,
  });

  final String title;
  final List<AdminVenuePhoto> photos;
  final bool enabled;
  final VoidCallback onAdd;
  final ValueChanged<AdminVenuePhoto> onRemove;

  @override
  Widget build(BuildContext context) {
    return AdminCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
          const SizedBox(height: 8),
          if (photos.isEmpty)
            const Text('Nenhuma foto.')
          else
            for (final photo in photos)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(photo.url, maxLines: 1, overflow: TextOverflow.ellipsis),
                trailing: IconButton(
                  onPressed: enabled ? () => onRemove(photo) : null,
                  icon: const Icon(Icons.delete_outline),
                ),
              ),
          TextButton(
            onPressed: enabled ? onAdd : null,
            child: const Text('Adicionar foto'),
          ),
        ],
      ),
    );
  }
}
