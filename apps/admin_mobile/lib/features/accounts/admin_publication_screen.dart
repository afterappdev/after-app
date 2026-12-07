import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/config/api_config.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/admin_theme.dart';
import '../../data/admin_account.dart';
import '../../data/admin_api.dart';
import 'admin_publication_gate.dart';
import 'pick_venue_image.dart';

const _orange = Color(0xFFF58634);
const _purple = Color(0xFF7739C6);
const _ink = Color(0xFF282829);
const _muted = Color(0xFF8A9391);
const _field = Color(0xFFF3F5F4);
const _canvas = Color(0xFFF6F8F7);

class AdminPublicationScreen extends StatefulWidget {
  const AdminPublicationScreen({super.key, required this.venue});

  final AdminVenueSummary venue;

  @override
  State<AdminPublicationScreen> createState() => _AdminPublicationScreenState();
}

class _AdminPublicationScreenState extends State<AdminPublicationScreen> {
  final _title = TextEditingController();
  final _description = TextEditingController();
  final _dates = <String>{};
  final _pushByDate = <String, String>{};
  bool _vip = false;
  bool _uploading = false;
  bool _publishing = false;
  String? _imageUrl;
  Uint8List? _imageBytes;
  String? _idempotencyKey;
  late DateTime _month;

  @override
  void initState() {
    super.initState();
    final today = _todaySp();
    _month = DateTime(today.year, today.month);
  }

  @override
  void dispose() {
    _title.dispose();
    _description.dispose();
    super.dispose();
  }

  DateTime _todaySp() {
    final sp = DateTime.now().toUtc().add(const Duration(hours: -3));
    return DateTime(sp.year, sp.month, sp.day);
  }

  String _fmt(DateTime day) =>
      '${day.year.toString().padLeft(4, '0')}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}';

  String _fmtBr(String iso) {
    final parts = iso.split('-');
    if (parts.length != 3) return iso;
    return '${parts[2]}/${parts[1]}/${parts[0]}';
  }

  String _monthTitle(DateTime month) {
    const names = [
      'Janeiro',
      'Fevereiro',
      'Março',
      'Abril',
      'Maio',
      'Junho',
      'Julho',
      'Agosto',
      'Setembro',
      'Outubro',
      'Novembro',
      'Dezembro',
    ];
    return '${names[month.month - 1]} De ${month.year}';
  }

  String _newKey() {
    final random = Random.secure();
    final bytes = List<int>.generate(24, (_) => random.nextInt(256));
    final encoded = base64Url.encode(bytes).replaceAll(RegExp(r'[^A-Za-z0-9_-]'), 'x');
    return encoded.length >= 16 ? encoded.substring(0, 24) : encoded.padRight(16, 'x');
  }

  String _pushLabel(String timing) {
    switch (timing) {
      case 'IMMEDIATE':
        return 'Envio imediato';
      case 'SLOT_11':
        return '11:00 (horário oficial)';
      case 'SLOT_17':
        return '17:00 (horário oficial)';
      default:
        return timing;
    }
  }

  List<String> _allowedPush(String date) {
    final sp = DateTime.now().toUtc().add(const Duration(hours: -3));
    final today = _fmt(DateTime(sp.year, sp.month, sp.day));
    final cmp = date.compareTo(today);
    if (cmp < 0) return const [];
    if (cmp > 0) return const ['SLOT_11', 'SLOT_17'];
    final minutes = sp.hour * 60 + sp.minute;
    if (minutes < 11 * 60) return const ['SLOT_11', 'SLOT_17'];
    if (minutes < 17 * 60) return const ['SLOT_17', 'IMMEDIATE'];
    return const ['IMMEDIATE'];
  }

  void _syncPushChoices() {
    _pushByDate.removeWhere((date, _) => !_dates.contains(date));
    if (!_vip) return;
    for (final date in _dates) {
      final options = _allowedPush(date);
      final current = _pushByDate[date];
      if (current == null || !options.contains(current)) {
        _pushByDate[date] = options.isEmpty ? '' : options.first;
      }
    }
  }

  bool get _pushReady {
    if (!_vip) return true;
    if (_dates.isEmpty) return false;
    _syncPushChoices();
    return _dates.every((date) => (_pushByDate[date] ?? '').isNotEmpty);
  }

  void _snack(String message) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  String? _validate() {
    if ((_imageUrl ?? '').isEmpty) return 'Selecione uma imagem da publicação.';
    final title = _title.text.trim();
    final description = _description.text.trim();
    if (title.isEmpty) return 'Informe o título da promoção.';
    if (title.length > 20) return 'O título pode ter no máximo 20 caracteres.';
    if (description.isEmpty) return 'Informe uma breve descrição.';
    if (description.length > 60) return 'A descrição pode ter no máximo 60 caracteres.';
    if (_dates.isEmpty) return 'Selecione ao menos uma data.';
    if (!_pushReady) {
      return 'Escolha um horário de aviso push VIP para cada data. Se um horário expirou, selecione outra opção.';
    }
    return null;
  }

  void _toggleDay(DateTime day) {
    final today = _todaySp();
    final date = DateTime(day.year, day.month, day.day);
    if (date.isBefore(today)) return;
    final key = _fmt(date);
    setState(() {
      if (_dates.contains(key)) {
        _dates.remove(key);
      } else {
        _dates.add(key);
      }
      _syncPushChoices();
    });
  }

  Future<void> _pickImage() async {
    if (_uploading) return;
    final file = await pickVenueImage();
    if (file == null || !mounted) return;
    if (file.bytes.length > 10 * 1024 * 1024) {
      _snack('A imagem deve ter no máximo 10MB.');
      return;
    }
    setState(() => _uploading = true);
    try {
      final url = await context.read<AdminApi>().uploadMedia(
            bytes: file.bytes,
            filename: file.filename,
            mimeType: file.mimeType,
          );
      if (!mounted) return;
      setState(() {
        _imageUrl = url;
        _imageBytes = file.bytes;
      });
    } on ApiException catch (e) {
      if (mounted) _snack(e.message);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _submit() async {
    final problem = _validate();
    if (problem != null) {
      _snack(problem);
      return;
    }
    final dates = _dates.toList()..sort();
    final cost = publicationCreditCost(dates.length);
    final balance = _vip ? widget.venue.vipCreditBalance : widget.venue.creditBalance;
    final choice = await showDialog<PublicationCreditChoice>(
      context: context,
      builder: (ctx) => _ConfirmPublicationDialog(
        cost: cost,
        balance: balance,
        vip: _vip,
        pushSummary: _vip
            ? dates.map((date) => '${_fmtBr(date)}: ${_pushLabel(_pushByDate[date]!)}').join('\n')
            : null,
      ),
    );
    if (choice == null || !mounted || _publishing) return;
    if (!publicationConfirmAllowed(
      choice: choice,
      balance: balance,
      cost: cost,
      pushReady: _pushReady,
    )) {
      return;
    }

    final key = _idempotencyKey ??= _newKey();
    setState(() => _publishing = true);
    try {
      await context.read<AdminApi>().createVenuePublication(
            venueId: widget.venue.id,
            imageUrl: _imageUrl!,
            title: _title.text.trim(),
            description: _description.text.trim(),
            tier: _vip ? 'VIP' : 'COMMON',
            dates: dates,
            pushEnabled: _vip,
            vipPublications: _vip
                ? [
                    for (final date in dates)
                      {'date': date, 'pushTiming': _pushByDate[date]!},
                  ]
                : const [],
            creditMode: choice == PublicationCreditChoice.courtesy ? 'COURTESY' : 'VENUE',
            idempotencyKey: key,
          );
      if (!mounted) return;
      _idempotencyKey = null;
      Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (!mounted) return;
      _snack(e.message);
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final dates = _dates.toList()..sort();
    final cost = publicationCreditCost(dates.length);
    return Scaffold(
      backgroundColor: _canvas,
      body: SafeArea(
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
              children: [
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(
                    onPressed: () => Navigator.of(context).pop(),
                    style: TextButton.styleFrom(
                      foregroundColor: _muted,
                      padding: EdgeInsets.zero,
                      minimumSize: const Size(0, 32),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    child: Text('← ${widget.venue.name}'),
                  ),
                ),
                const Text(
                  'Créditos e publicações',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 22, color: _ink),
                ),
                const SizedBox(height: 14),
                _WalletRow(venue: widget.venue),
                const SizedBox(height: 16),
                const Text(
                  'Nova publicação',
                  style: TextStyle(fontWeight: FontWeight.w800, fontSize: 18, color: _ink),
                ),
                const SizedBox(height: 4),
                const Text(
                  'Faça o upload da sua imagem e escolha quando deseja publicar',
                  style: TextStyle(fontSize: 13, height: 1.35, color: _muted),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(20),
                    boxShadow: AdminTheme.cardShadow,
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const _SectionLabel('1. Upload da imagem'),
                      _UploadZone(
                        uploading: _uploading,
                        bytes: _imageBytes,
                        url: _imageUrl,
                        onTap: _pickImage,
                      ),
                      const SizedBox(height: 14),
                      const _SectionLabel('2. Título e descrição'),
                      TextField(
                        controller: _title,
                        maxLength: 20,
                        style: const TextStyle(fontWeight: FontWeight.w700, color: _ink),
                        decoration: _fieldDecoration('Título da promoção'),
                      ),
                      const SizedBox(height: 8),
                      TextField(
                        controller: _description,
                        maxLength: 60,
                        minLines: 2,
                        maxLines: 3,
                        decoration: _fieldDecoration('Breve descrição'),
                      ),
                      const SizedBox(height: 14),
                      const _SectionLabel('3. Plano'),
                      Row(
                        children: [
                          Expanded(
                            child: _PlanChip(
                              label: 'Comum',
                              selected: !_vip,
                              selectedColor: _orange,
                              icon: Icons.star,
                              onTap: () => setState(() {
                                _vip = false;
                                _syncPushChoices();
                              }),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: _PlanChip(
                              label: 'VIP',
                              selected: _vip,
                              selectedColor: _purple,
                              icon: Icons.workspace_premium,
                              onTap: () => setState(() {
                                _vip = true;
                                _syncPushChoices();
                              }),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      const _SectionLabel('4. Datas'),
                      _MonthCalendar(
                        month: _month,
                        title: _monthTitle(_month),
                        today: _todaySp(),
                        selected: _dates,
                        onPrev: () => setState(() {
                          _month = DateTime(_month.year, _month.month - 1);
                        }),
                        onNext: () => setState(() {
                          _month = DateTime(_month.year, _month.month + 1);
                        }),
                        onToggle: _toggleDay,
                        dayKey: _fmt,
                      ),
                      if (dates.isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Text(
                          'Selecionadas: ${dates.map(_fmtBr).join(', ')}',
                          style: const TextStyle(fontSize: 13, color: _ink),
                        ),
                      ],
                      if (_vip && dates.isNotEmpty) ...[
                        const SizedBox(height: 14),
                        const Text(
                          '5. Horário push VIP',
                          style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: _ink),
                        ),
                        const SizedBox(height: 8),
                        for (final date in dates) ...[
                          _PushRow(
                            label: _fmtBr(date),
                            value: _pushByDate[date] ?? '',
                            options: _allowedPush(date),
                            optionLabel: _pushLabel,
                            onChanged: (timing) => setState(() => _pushByDate[date] = timing),
                          ),
                          const SizedBox(height: 8),
                        ],
                      ],
                      const SizedBox(height: 8),
                      Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 12,
                        runSpacing: 12,
                        children: [
                          Text.rich(
                            TextSpan(
                              style: const TextStyle(fontSize: 13, color: _ink),
                              children: [
                                const TextSpan(text: 'Custo estimado: '),
                                TextSpan(
                                  text: '$cost',
                                  style: const TextStyle(fontWeight: FontWeight.w800),
                                ),
                                TextSpan(
                                  text: ' crédito(s) ${_vip ? 'VIP' : 'comum'} (${dates.length} dia(s) × 1)',
                                ),
                              ],
                            ),
                          ),
                          FilledButton(
                            onPressed: _publishing || _uploading ? null : _submit,
                            style: FilledButton.styleFrom(
                              backgroundColor: _orange,
                              foregroundColor: Colors.white,
                              disabledBackgroundColor: const Color(0xFFF3C09A),
                              minimumSize: const Size(0, 48),
                              padding: const EdgeInsets.symmetric(horizontal: 18),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                              textStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                            ),
                            child: Text(_publishing ? 'Publicando…' : 'Publicar na HOME'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

InputDecoration _fieldDecoration(String hint) {
  return InputDecoration(
    hintText: hint,
    counterText: '',
    filled: true,
    fillColor: _field,
    hintStyle: const TextStyle(color: _muted, fontWeight: FontWeight.w500),
    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
    border: OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: const BorderSide(color: Color(0xFFE6E8E7)),
    ),
    enabledBorder: OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: const BorderSide(color: Color(0xFFE6E8E7)),
    ),
    focusedBorder: OutlineInputBorder(
      borderRadius: BorderRadius.circular(14),
      borderSide: const BorderSide(color: _orange, width: 1.4),
    ),
  );
}

class _SectionLabel extends StatelessWidget {
  const _SectionLabel(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Text(
        text,
        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: _ink),
      ),
    );
  }
}

class _WalletRow extends StatelessWidget {
  const _WalletRow({required this.venue});

  final AdminVenueSummary venue;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: _WalletCard(
            label: 'Créditos comuns',
            value: venue.creditBalance,
            hint: '1 créd./dia na publicação comum',
            color: _orange,
            background: const [Color(0xFFFFF7F2), Color(0xFFFFE8D6)],
            icon: Icons.star,
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: _WalletCard(
            label: 'Créditos VIP',
            value: venue.vipCreditBalance,
            hint: '1 créd. VIP/dia + push',
            color: _purple,
            background: const [Color(0xFFFBF8FE), Color(0xFFEDE4F8)],
            icon: Icons.workspace_premium,
          ),
        ),
      ],
    );
  }
}

class _WalletCard extends StatelessWidget {
  const _WalletCard({
    required this.label,
    required this.value,
    required this.hint,
    required this.color,
    required this.background,
    required this.icon,
  });

  final String label;
  final int value;
  final String hint;
  final Color color;
  final List<Color> background;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        gradient: LinearGradient(colors: background),
        boxShadow: AdminTheme.cardShadow,
      ),
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 14, color: color),
              const SizedBox(width: 6),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: color),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            '$value',
            style: TextStyle(fontSize: 28, fontWeight: FontWeight.w800, height: 1.1, color: color),
          ),
          const SizedBox(height: 4),
          Text(
            hint,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 11, color: _ink),
          ),
        ],
      ),
    );
  }
}

class _UploadZone extends StatelessWidget {
  const _UploadZone({
    required this.uploading,
    required this.bytes,
    required this.url,
    required this.onTap,
  });

  final bool uploading;
  final Uint8List? bytes;
  final String? url;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final resolved = ApiConfig.resolveMediaUrl(url);
    Widget child;
    if (uploading) {
      child = const SizedBox(
        height: 116,
        child: Center(child: CircularProgressIndicator(color: _orange)),
      );
    } else if (bytes != null || (resolved != null && resolved.isNotEmpty)) {
      child = ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: SizedBox(
          height: 160,
          width: double.infinity,
          child: bytes != null
              ? Image.memory(bytes!, fit: BoxFit.cover)
              : Image.network(resolved!, fit: BoxFit.cover),
        ),
      );
    } else {
      child = const SizedBox(
        height: 116,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.cloud_upload_outlined, color: _orange, size: 36),
            SizedBox(height: 8),
            Text(
              'Toque para selecionar uma imagem',
              style: TextStyle(fontWeight: FontWeight.w600, fontSize: 13, color: _ink),
            ),
            SizedBox(height: 4),
            Text(
              'PNG, JPG ou JPEG • Máx. 10MB',
              style: TextStyle(fontSize: 11, color: _muted),
            ),
          ],
        ),
      );
    }

    return Material(
      color: const Color(0xFFFFFAF6),
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        onTap: uploading ? null : onTap,
        borderRadius: BorderRadius.circular(16),
        child: CustomPaint(
          painter: _DashedRRectPainter(),
          child: Padding(padding: const EdgeInsets.all(12), child: child),
        ),
      ),
    );
  }
}

class _DashedRRectPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = _orange
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.6;
    final path = Path()
      ..addRRect(RRect.fromRectAndRadius(Offset.zero & size, const Radius.circular(16)));
    for (final metric in path.computeMetrics()) {
      var distance = 0.0;
      while (distance < metric.length) {
        final end = (distance + 6).clamp(0, metric.length).toDouble();
        canvas.drawPath(metric.extractPath(distance, end), paint);
        distance += 10;
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _PlanChip extends StatelessWidget {
  const _PlanChip({
    required this.label,
    required this.selected,
    required this.selectedColor,
    required this.icon,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final Color selectedColor;
  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? selectedColor : Colors.white,
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Container(
          height: 44,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: selectedColor, width: 1.5),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 16, color: selected ? Colors.white : selectedColor),
              const SizedBox(width: 8),
              Text(
                label,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                  color: selected ? Colors.white : _ink,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MonthCalendar extends StatelessWidget {
  const _MonthCalendar({
    required this.month,
    required this.title,
    required this.today,
    required this.selected,
    required this.onPrev,
    required this.onNext,
    required this.onToggle,
    required this.dayKey,
  });

  final DateTime month;
  final String title;
  final DateTime today;
  final Set<String> selected;
  final VoidCallback onPrev;
  final VoidCallback onNext;
  final ValueChanged<DateTime> onToggle;
  final String Function(DateTime day) dayKey;

  @override
  Widget build(BuildContext context) {
    final first = DateTime(month.year, month.month, 1);
    final days = DateTime(month.year, month.month + 1, 0).day;
    final cells = <DateTime?>[
      for (var i = 0; i < first.weekday % 7; i++) null,
      for (var day = 1; day <= days; day++) DateTime(month.year, month.month, day),
    ];
    while (cells.length % 7 != 0) {
      cells.add(null);
    }

    return Column(
      children: [
        Row(
          children: [
            _MonthArrow(label: '‹', onTap: onPrev),
            Expanded(
              child: Text(
                title,
                textAlign: TextAlign.center,
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: _ink),
              ),
            ),
            KeyedSubtree(
              key: const Key('pub-next-month'),
              child: _MonthArrow(label: '›', onTap: onNext),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            for (final label in ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'])
              Expanded(
                child: Text(
                  label,
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 12, color: _muted),
                ),
              ),
          ],
        ),
        const SizedBox(height: 4),
        for (var week = 0; week < cells.length; week += 7)
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Row(
              children: [
                for (final day in cells.sublist(week, week + 7))
                  Expanded(
                    child: day == null
                        ? const SizedBox(height: 32)
                        : KeyedSubtree(
                            key: ValueKey('pub-day-${day.day}'),
                            child: _DayCell(
                            day: day.day,
                            selected: selected.contains(dayKey(day)),
                            enabled: !DateTime(day.year, day.month, day.day).isBefore(today),
                            onTap: () => onToggle(day),
                          ),
                        ),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}

class _MonthArrow extends StatelessWidget {
  const _MonthArrow({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 32,
      height: 32,
      child: OutlinedButton(
        onPressed: onTap,
        style: OutlinedButton.styleFrom(
          padding: EdgeInsets.zero,
          foregroundColor: _ink,
          side: const BorderSide(color: Color(0xFFE4E4E8)),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        ),
        child: Text(label, style: const TextStyle(fontSize: 16, height: 1)),
      ),
    );
  }
}

class _DayCell extends StatelessWidget {
  const _DayCell({
    required this.day,
    required this.selected,
    required this.enabled,
    required this.onTap,
  });

  final int day;
  final bool selected;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 2),
      child: Material(
        color: selected ? _orange : Colors.white,
        shape: const CircleBorder(),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: enabled ? onTap : null,
          child: Container(
            height: 32,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(
                color: selected ? _orange : const Color(0xFFE4E4E8),
              ),
            ),
            child: Text(
              '$day',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: selected
                    ? Colors.white
                    : enabled
                        ? _ink
                        : const Color(0xFFC5C8C7),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _PushRow extends StatelessWidget {
  const _PushRow({
    required this.label,
    required this.value,
    required this.options,
    required this.optionLabel,
    required this.onChanged,
  });

  final String label;
  final String value;
  final List<String> options;
  final String Function(String timing) optionLabel;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFE6E8E7)),
      ),
      child: Row(
        children: [
          Text(label, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: _ink)),
          const SizedBox(width: 10),
          Expanded(
            child: DropdownButtonHideUnderline(
              child: DropdownButton<String>(
                isExpanded: true,
                value: options.contains(value) ? value : null,
                hint: const Text('Horário'),
                borderRadius: BorderRadius.circular(12),
                items: [
                  for (final option in options)
                    DropdownMenuItem(
                      value: option,
                      child: Text(optionLabel(option), style: const TextStyle(fontSize: 13)),
                    ),
                ],
                onChanged: options.isEmpty ? null : (next) {
                  if (next != null) onChanged(next);
                },
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ConfirmPublicationDialog extends StatefulWidget {
  const _ConfirmPublicationDialog({
    required this.cost,
    required this.balance,
    required this.vip,
    required this.pushSummary,
  });

  final int cost;
  final int balance;
  final bool vip;
  final String? pushSummary;

  @override
  State<_ConfirmPublicationDialog> createState() => _ConfirmPublicationDialogState();
}

class _ConfirmPublicationDialogState extends State<_ConfirmPublicationDialog> {
  PublicationCreditChoice _choice = PublicationCreditChoice.courtesy;

  @override
  Widget build(BuildContext context) {
    final allowed = publicationConfirmAllowed(
      choice: _choice,
      balance: widget.balance,
      cost: widget.cost,
      pushReady: true,
    );
    final kind = widget.vip ? 'VIP' : 'comum';
    return AlertDialog(
      title: Text(widget.vip ? 'Publicar ${widget.cost} crédito(s) VIP?' : 'Publicar por ${widget.cost} crédito(s) comum?'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (widget.pushSummary != null) Text(widget.pushSummary!),
          const SizedBox(height: 8),
          Text('Saldo $kind do estabelecimento: ${widget.balance}'),
          const SizedBox(height: 12),
          SegmentedButton<PublicationCreditChoice>(
            segments: const [
              ButtonSegment(
                value: PublicationCreditChoice.courtesy,
                label: Text('Cortesia'),
              ),
              ButtonSegment(
                value: PublicationCreditChoice.venue,
                label: Text('Usar crédito'),
              ),
            ],
            selected: {_choice},
            onSelectionChanged: (value) => setState(() => _choice = value.first),
          ),
          const SizedBox(height: 8),
          Text(
            _choice == PublicationCreditChoice.courtesy
                ? 'Sem débito na carteira.'
                : allowed
                    ? 'Debita o saldo $kind.'
                    : 'Saldo $kind insuficiente.',
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancelar'),
        ),
        FilledButton(
          onPressed: allowed ? () => Navigator.of(context).pop(_choice) : null,
          style: FilledButton.styleFrom(backgroundColor: _orange, foregroundColor: Colors.white),
          child: const Text('Publicar na HOME'),
        ),
      ],
    );
  }
}
