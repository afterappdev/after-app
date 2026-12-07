import 'package:flutter/material.dart';

import '../../core/config/api_config.dart';
import '../../core/theme/admin_theme.dart';
import 'admin_venue_amenities.dart';
import 'admin_venue_categories.dart';
import 'venue_hours_form.dart';

const _claimPurple = Color(0xFF6B4EFF);
const _ink = Color(0xFF282829);
const _muted = Color(0xFF8B8B96);
const _hoursMuted = Color(0xFF6B6B75);
const _canvas = Color(0xFFF6F8F7);
const _orange = Color(0xFFF58634);

class StandardProfilePreviewPanel extends StatelessWidget {
  const StandardProfilePreviewPanel({
    super.key,
    required this.name,
    required this.category,
    required this.city,
    required this.state,
    required this.address,
    required this.instagram,
    required this.logoUrl,
    required this.hoursJson,
    required this.amenityFlags,
  });

  final String name;
  final String category;
  final String city;
  final String state;
  final String address;
  final String instagram;
  final String? logoUrl;
  final Map<String, dynamic> hoursJson;
  final Map<String, bool> amenityFlags;

  @override
  Widget build(BuildContext context) {
    return StandardProfilePreviewBody(
      name: name,
      category: category,
      city: city,
      state: state,
      address: address,
      instagram: instagram,
      logoUrl: logoUrl,
      hoursJson: hoursJson,
      amenityFlags: amenityFlags,
    );
  }
}

Future<void> showStandardProfilePreviewDialog(
  BuildContext context, {
  required String name,
  required String category,
  required String city,
  required String state,
  required String address,
  required String instagram,
  required String? logoUrl,
  required Map<String, dynamic> hoursJson,
  required Map<String, bool> amenityFlags,
}) {
  return showDialog<void>(
    context: context,
    builder: (ctx) {
      final maxHeight = MediaQuery.sizeOf(ctx).height * 0.92;
      return Dialog(
        insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AdminTheme.radiusLg),
        ),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: 440, maxHeight: maxHeight),
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 10, 8, 8),
                child: Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'Prévia no app',
                        style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Fechar',
                      onPressed: () => Navigator.of(ctx).pop(),
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: ClipRRect(
                  borderRadius: const BorderRadius.only(
                    bottomLeft: Radius.circular(AdminTheme.radiusLg),
                    bottomRight: Radius.circular(AdminTheme.radiusLg),
                  ),
                  child: ColoredBox(
                    color: _canvas,
                    child: Column(
                      children: [
                        _PreviewAppToolbar(),
                        Expanded(
                          child: SingleChildScrollView(
                            padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
                            child: StandardProfilePreviewBody(
                              name: name,
                              category: category,
                              city: city,
                              state: state,
                              address: address,
                              instagram: instagram,
                              logoUrl: logoUrl,
                              hoursJson: hoursJson,
                              amenityFlags: amenityFlags,
                            ),
                          ),
                        ),
                        const _PreviewBottomNav(),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      );
    },
  );
}

class StandardProfilePreviewBody extends StatelessWidget {
  const StandardProfilePreviewBody({
    super.key,
    required this.name,
    required this.category,
    required this.city,
    required this.state,
    required this.address,
    required this.instagram,
    required this.logoUrl,
    required this.hoursJson,
    required this.amenityFlags,
  });

  final String name;
  final String category;
  final String city;
  final String state;
  final String address;
  final String instagram;
  final String? logoUrl;
  final Map<String, dynamic> hoursJson;
  final Map<String, bool> amenityFlags;

  @override
  Widget build(BuildContext context) {
    final resolvedLogo = ApiConfig.resolveMediaUrl(logoUrl) ?? '';
    final cityLine = [
      if (city.isNotEmpty) city,
      if (state.isNotEmpty) state,
    ].join(', ');
    final categoryLabel = presentCategoryLabel(category);
    final contactMap = {
      for (final e in amenityFlags.entries)
        if (e.value) e.key: true,
    };

    return ColoredBox(
      color: Colors.white,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              ClipOval(
                child: resolvedLogo.isNotEmpty
                    ? Image.network(
                        resolvedLogo,
                        width: 72,
                        height: 72,
                        fit: BoxFit.cover,
                        errorBuilder: (_, e, s) => const _LogoPlaceholder(),
                      )
                    : const _LogoPlaceholder(),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      name.isEmpty ? 'Nome do local' : name,
                      style: _titleStyle(),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      categoryLabel.isEmpty ? 'Categoria' : categoryLabel,
                      style: _bodyMutedStyle(14),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (instagram.trim().isNotEmpty) ...[
            const SizedBox(height: 20),
            _InstagramContactCard(handle: _instagramLabel(instagram)),
          ],
          const SizedBox(height: 20),
          const _SectionTitle('Comodidades'),
          const SizedBox(height: 12),
          _PreviewOwnedAmenities(contacts: contactMap),
          const _SectionDivider(),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Padding(
                padding: EdgeInsets.only(top: 2),
                child: Icon(Icons.location_on, color: _orange, size: 22),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const _SectionTitle('Endereço'),
                    const SizedBox(height: 2),
                    if (address.isNotEmpty)
                      Text(address, style: _bodyMutedStyle(13, height: 1.35)),
                    Text(
                      cityLine.isEmpty ? 'Endereço não informado' : cityLine,
                      style: _bodyMutedStyle(13, height: 1.35),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              OutlinedButton.icon(
                onPressed: null,
                style: OutlinedButton.styleFrom(
                  foregroundColor: _orange,
                  disabledForegroundColor: _orange,
                  side: const BorderSide(color: Color(0xFFC5D4CF)),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  minimumSize: Size.zero,
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  visualDensity: VisualDensity.compact,
                  textStyle: const TextStyle(
                    fontFamily: AdminTheme.fontFamily,
                    fontWeight: FontWeight.w700,
                    fontSize: 12,
                  ),
                ),
                icon: const Icon(Icons.open_in_new, size: 14),
                label: const Text('Ver no mapa'),
              ),
            ],
          ),
          const _SectionDivider(),
          const Row(
            children: [
              Icon(Icons.schedule, color: _orange, size: 22),
              SizedBox(width: 8),
              _SectionTitle('Horário de funcionamento'),
            ],
          ),
          const SizedBox(height: 12),
          ..._hoursRows(hoursJson),
          const SizedBox(height: 32),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: null,
              style: FilledButton.styleFrom(
                backgroundColor: _claimPurple,
                disabledBackgroundColor: _claimPurple,
                disabledForegroundColor: Colors.white,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
                textStyle: const TextStyle(
                  fontFamily: AdminTheme.fontFamily,
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                ),
              ),
              child: const Text(
                'Criar perfil completo do local (sou o responsável)',
                textAlign: TextAlign.center,
                style: TextStyle(height: 1.35),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _PreviewAppToolbar extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: Colors.white,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(4, 4, 8, 0),
        child: Row(
          children: [
            IconButton(
              onPressed: null,
              icon: const Icon(Icons.arrow_back, color: _ink),
            ),
            const Spacer(),
            IconButton(
              onPressed: null,
              icon: const Icon(Icons.more_vert, color: _ink),
            ),
          ],
        ),
      ),
    );
  }
}

class _PreviewBottomNav extends StatelessWidget {
  const _PreviewBottomNav();

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: Colors.white,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(8, 6, 8, 4),
          child: Row(
            children: [
              _NavItem(icon: Icons.home_rounded, label: 'Home', active: false),
              _NavItem(icon: Icons.search_rounded, label: 'Pesquisar locais', active: true),
              _NavItem(icon: Icons.favorite_border_rounded, label: 'Favoritos', active: false),
              _NavItem(icon: Icons.person_outline_rounded, label: 'Perfil', active: false),
            ],
          ),
        ),
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  const _NavItem({
    required this.icon,
    required this.label,
    required this.active,
  });

  final IconData icon;
  final String label;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final color = active ? _orange : _muted;
    return Expanded(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 22, color: color),
          const SizedBox(height: 2),
          Text(
            label,
            textAlign: TextAlign.center,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontFamily: AdminTheme.fontFamily,
              fontSize: 9,
              fontWeight: FontWeight.w600,
              height: 1.1,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

class _InstagramContactCard extends StatelessWidget {
  const _InstagramContactCard({required this.handle});

  final String handle;

  @override
  Widget build(BuildContext context) {
    const accent = Color(0xFFE1306C);
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(18),
      child: Ink(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(18),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.06),
              blurRadius: 16,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: const BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(
                    begin: Alignment.bottomLeft,
                    end: Alignment.topRight,
                    colors: [
                      Color(0xFFF58529),
                      Color(0xFFDD2A7B),
                      Color(0xFF8134AF),
                    ],
                  ),
                ),
                alignment: Alignment.center,
                child: const Icon(Icons.camera_alt_outlined, color: Colors.white, size: 20),
              ),
              const SizedBox(height: 10),
              const Text(
                'Instagram',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontFamily: AdminTheme.fontFamily,
                  fontWeight: FontWeight.w800,
                  fontSize: 14,
                  color: _ink,
                ),
              ),
              const SizedBox(height: 2),
              const Text(
                'Acompanhe novidades',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontFamily: AdminTheme.fontFamily,
                  fontSize: 11,
                  color: _muted,
                ),
              ),
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                decoration: BoxDecoration(
                  color: accent,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      handle,
                      style: const TextStyle(
                        fontFamily: AdminTheme.fontFamily,
                        fontWeight: FontWeight.w700,
                        fontSize: 11,
                        color: Colors.white,
                      ),
                    ),
                    const SizedBox(width: 4),
                    const Icon(Icons.chevron_right_rounded, color: Colors.white, size: 18),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PreviewOwnedAmenities extends StatelessWidget {
  const _PreviewOwnedAmenities({required this.contacts});

  final Map<String, dynamic> contacts;

  @override
  Widget build(BuildContext context) {
    final items = adminVenueAmenities.where((item) => contacts[item.key] == true).toList();
    if (items.isEmpty) {
      return Text('Nenhuma comodidade informada.', style: _bodyMutedStyle(13));
    }
    return Column(
      children: [
        for (var i = 0; i < items.length; i += 2)
          Padding(
            padding: EdgeInsets.only(bottom: i + 2 < items.length ? 8 : 0),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: _AmenityCell(item: items[i])),
                const SizedBox(width: 8),
                Expanded(
                  child: i + 1 < items.length
                      ? _AmenityCell(item: items[i + 1])
                      : const SizedBox(),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

class _AmenityCell extends StatelessWidget {
  const _AmenityCell({required this.item});

  final AdminVenueAmenity item;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 2),
      child: Row(
        children: [
          Icon(item.icon, size: 20, color: _orange),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              item.label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontFamily: AdminTheme.fontFamily,
                fontSize: 12,
                height: 1.2,
                fontWeight: FontWeight.w700,
                color: _ink,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    return Text(
      text,
      style: const TextStyle(
        fontFamily: AdminTheme.fontFamily,
        fontWeight: FontWeight.w700,
        fontSize: 15,
        color: _ink,
      ),
    );
  }
}

class _SectionDivider extends StatelessWidget {
  const _SectionDivider();

  @override
  Widget build(BuildContext context) {
    return const Padding(
      padding: EdgeInsets.symmetric(vertical: 20),
      child: Divider(height: 1, thickness: 1, color: Color(0xFFEDEEF0)),
    );
  }
}

class _LogoPlaceholder extends StatelessWidget {
  const _LogoPlaceholder();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 72,
      height: 72,
      decoration: const BoxDecoration(
        color: Color(0xFFF0F0F3),
        shape: BoxShape.circle,
      ),
      alignment: Alignment.center,
      child: const Icon(Icons.storefront, color: _muted),
    );
  }
}

TextStyle _titleStyle() {
  return const TextStyle(
    fontFamily: AdminTheme.fontFamily,
    fontWeight: FontWeight.w700,
    fontSize: 20,
    color: _ink,
  );
}

TextStyle _bodyMutedStyle(double size, {double height = 1.2}) {
  return TextStyle(
    fontFamily: AdminTheme.fontFamily,
    fontSize: size,
    height: height,
    color: _muted,
  );
}

String _instagramLabel(String raw) {
  final handle = raw.trim();
  if (handle.startsWith('@')) return handle;
  if (handle.contains('instagram.com')) {
    final parts = Uri.tryParse(handle.startsWith('http') ? handle : 'https://$handle')
        ?.pathSegments;
    if (parts != null && parts.isNotEmpty) return '@${parts.last}';
  }
  return '@${handle.replaceFirst('@', '')}';
}

List<Widget> _hoursRows(Map<String, dynamic> hoursJson) {
  if (hoursJson.isEmpty) {
    return [
      Text('Horário não informado.', style: _bodyMutedStyle(13)),
    ];
  }
  return venueProfileDays.map((day) {
    final text = _formatDayHours(hoursJson[day.key]);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Expanded(
            child: Text(
              day.label,
              style: const TextStyle(
                fontFamily: AdminTheme.fontFamily,
                fontSize: 13,
                color: _hoursMuted,
              ),
            ),
          ),
          Text(
            text,
            style: const TextStyle(
              fontFamily: AdminTheme.fontFamily,
              fontSize: 13,
              color: _hoursMuted,
            ),
          ),
        ],
      ),
    );
  }).toList();
}

String _formatDayHours(Object? value) => formatVenueDayHoursText(value);