import 'package:flutter/material.dart';

import '../../core/theme/admin_theme.dart';
import 'venue_hours_form.dart';
import 'venue_time_hm_input.dart';

String? validateVenueProfileHours({
  VenueHoursEditorState? editor,
  Map<String, dynamic> loaded = const {},
}) {
  if (editor != null) return editor.validate();
  return validateHoursForm(parseHoursForm(loaded.isEmpty ? null : loaded));
}

Map<String, dynamic> serializeVenueProfileHours({
  VenueHoursEditorState? editor,
  Map<String, dynamic> loaded = const {},
}) {
  if (editor != null) return editor.toJson();
  if (loaded.isNotEmpty) return Map<String, dynamic>.from(loaded);
  return buildHoursJson(createDefaultHoursForm());
}

class VenueHoursEditor extends StatefulWidget {
  const VenueHoursEditor({super.key, required this.hoursJson, this.onEdited});

  final Map<String, dynamic> hoursJson;
  final VoidCallback? onEdited;

  @override
  VenueHoursEditorState createState() => VenueHoursEditorState();
}

class VenueHoursEditorState extends State<VenueHoursEditor>
    with AutomaticKeepAliveClientMixin {
  late HoursFormState _form;
  final Map<String, TextEditingController> _controllers = {};

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _form = parseHoursForm(
      widget.hoursJson.isEmpty ? null : Map<String, dynamic>.from(widget.hoursJson),
    );
    _syncControllers(_form, force: true);
  }

  @override
  void didUpdateWidget(covariant VenueHoursEditor oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.hoursJson != widget.hoursJson) {
      _form = parseHoursForm(
        widget.hoursJson.isEmpty ? null : Map<String, dynamic>.from(widget.hoursJson),
      );
      _syncControllers(_form, force: true);
    }
  }

  @override
  void dispose() {
    for (final c in _controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  String? validate() => validateHoursForm(_form);

  Map<String, dynamic> toJson() => buildHoursJson(_form);

  String _ctrlKey(String day, int period, String field) => '$day-$period-$field';

  TextEditingController _controllerFor(String day, int period, String field, String initial) {
    final key = _ctrlKey(day, period, field);
    final existing = _controllers[key];
    if (existing != null) return existing;
    final c = TextEditingController(text: normalizeVenueTime(initial));
    c.addListener(() {
      if (!mounted) return;
      _commitPeriod(day, period);
    });
    _controllers[key] = c;
    return c;
  }

  void _syncControllers(HoursFormState state, {bool force = false}) {
    for (final d in venueHoursDays) {
      final day = state.days[d.key];
      if (day == null) continue;
      final count = state.mode == HoursMode.split ? 2 : 1;
      for (var i = 0; i < count; i++) {
        final slot = i < day.periods.length ? day.periods[i] : defaultSplitPeriod(i);
        for (final entry in [('open', slot.open), ('close', slot.close)]) {
          final key = _ctrlKey(d.key, i, entry.$1);
          final next = normalizeVenueTime(entry.$2);
          final existing = _controllers[key];
          if (existing == null) {
            _controllers[key] = TextEditingController(text: next);
            continue;
          }
          if (force || existing.text != next) {
            existing.text = next;
          }
        }
      }
    }
  }

  void _notify() {
    setState(() {});
    widget.onEdited?.call();
  }

  void _setMode(HoursMode mode) {
    if (mode == _form.mode) return;
    final nextDays = <String, DayHoursForm>{};
    for (final d in venueHoursDays) {
      final day = _form.days[d.key];
      if (day == null) continue;
      if (day.closed) {
        nextDays[d.key] = day;
        continue;
      }
      if (mode == HoursMode.single) {
        final first = day.periods.isNotEmpty ? day.periods.first : defaultTimeSlot();
        nextDays[d.key] = day.copyWith(periods: [first]);
      } else {
        final first = day.periods.isNotEmpty ? day.periods[0] : defaultSplitPeriod(0);
        final second = day.periods.length > 1 ? day.periods[1] : defaultSplitPeriod(1);
        nextDays[d.key] = day.copyWith(periods: [first, second]);
      }
    }
    final next = _form.copyWith(mode: mode, days: nextDays);
    _form = next;
    _syncControllers(next, force: true);
    _notify();
  }

  void _toggleDay(String key) {
    final day = _form.days[key];
    if (day == null) return;
    final closed = !day.closed;
    final nextDay = closed
        ? day.copyWith(closed: true)
        : day.copyWith(
            closed: false,
            periods: _form.mode == HoursMode.split
                ? [defaultSplitPeriod(0), defaultSplitPeriod(1)]
                : [day.periods.isNotEmpty ? day.periods.first : defaultTimeSlot()],
          );
    _form = _form.copyWith(
      days: {..._form.days, key: nextDay},
    );
    _syncControllers(_form, force: true);
    _notify();
  }

  void _commitPeriod(String dayKey, int index) {
    final day = _form.days[dayKey];
    if (day == null || day.closed) return;
    final open = normalizeVenueTime(
      _controllerFor(dayKey, index, 'open', '10:00').text,
    );
    final close = normalizeVenueTime(
      _controllerFor(dayKey, index, 'close', '22:00').text,
    );
    final periods = [...day.periods];
    while (periods.length <= index) {
      periods.add(defaultSplitPeriod(periods.length));
    }
    periods[index] = TimeSlot(open: open, close: close);
    _form = _form.copyWith(
      days: {..._form.days, dayKey: day.copyWith(periods: periods)},
    );
  }

  Widget _modeButton(String label, HoursMode mode) {
    final selected = _form.mode == mode;
    return Expanded(
      child: Material(
        color: selected ? AdminTheme.orange : Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(
            color: selected ? AdminTheme.orange : const Color(0xFFE8E8EE),
          ),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: () => _setMode(mode),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Text(
              label,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontFamily: AdminTheme.fontFamily,
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: selected ? Colors.white : const Color(0xFF282829),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _periodLine({required String dayKey, required int index}) {
    final open = _controllerFor(dayKey, index, 'open', '10:00');
    final close = _controllerFor(dayKey, index, 'close', '22:00');
    return Row(
      mainAxisAlignment: MainAxisAlignment.start,
      children: [
        VenueHmTimeInput(controller: open),
        const Padding(
          padding: EdgeInsets.symmetric(horizontal: 4),
          child: Text(
            'às',
            style: TextStyle(
              fontFamily: AdminTheme.fontFamily,
              fontSize: 12,
              color: Color(0xFF8B8B96),
            ),
          ),
        ),
        VenueHmTimeInput(controller: close),
      ],
    );
  }

  Widget _dayRow(String key, String label) {
    final day = _form.days[key];
    if (day == null) return const SizedBox.shrink();

    if (day.closed) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          children: [
            SizedBox(
              height: 32,
              child: FittedBox(
                child: Switch(
                  value: false,
                  onChanged: (_) => _toggleDay(key),
                  materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  activeThumbColor: Colors.white,
                  activeTrackColor: AdminTheme.orange,
                ),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                label,
                style: const TextStyle(
                  fontFamily: AdminTheme.fontFamily,
                  fontWeight: FontWeight.w700,
                  fontSize: 13,
                  color: Color(0xFF282829),
                ),
              ),
            ),
            const Text(
              'Fechado',
              style: TextStyle(
                fontFamily: AdminTheme.fontFamily,
                fontSize: 12,
                color: Color(0xFF8B8B96),
              ),
            ),
          ],
        ),
      );
    }

    if (_form.mode == HoursMode.single) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          children: [
            SizedBox(
              height: 32,
              child: FittedBox(
                child: Switch(
                  value: true,
                  onChanged: (_) => _toggleDay(key),
                  materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  activeThumbColor: Colors.white,
                  activeTrackColor: AdminTheme.orange,
                ),
              ),
            ),
            const SizedBox(width: 8),
            SizedBox(
              width: 68,
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontFamily: AdminTheme.fontFamily,
                  fontWeight: FontWeight.w700,
                  fontSize: 13,
                  color: Color(0xFF282829),
                ),
              ),
            ),
            Expanded(
              child: Focus(
                onFocusChange: (_) => _commitPeriod(key, 0),
                child: _periodLine(dayKey: key, index: 0),
              ),
            ),
          ],
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              SizedBox(
                height: 32,
                child: FittedBox(
                  child: Switch(
                    value: true,
                    onChanged: (_) => _toggleDay(key),
                    materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    activeThumbColor: Colors.white,
                    activeTrackColor: AdminTheme.orange,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  label,
                  style: const TextStyle(
                    fontFamily: AdminTheme.fontFamily,
                    fontWeight: FontWeight.w700,
                    fontSize: 13,
                    color: Color(0xFF282829),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Focus(
            onFocusChange: (_) => _commitPeriod(key, 0),
            child: _periodLine(dayKey: key, index: 0),
          ),
          const SizedBox(height: 4),
          Focus(
            onFocusChange: (_) => _commitPeriod(key, 1),
            child: _periodLine(dayKey: key, index: 1),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: AdminTheme.orange.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(12),
              ),
              child: const Icon(
                Icons.calendar_today_outlined,
                size: 20,
                color: AdminTheme.orange,
              ),
            ),
            const SizedBox(width: 12),
            const Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Horário de atendimento',
                    style: TextStyle(
                      fontFamily: AdminTheme.fontFamily,
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                      color: Color(0xFF282829),
                    ),
                  ),
                  SizedBox(height: 4),
                  Text(
                    'Defina os dias e períodos em que seu estabelecimento está aberto.',
                    style: TextStyle(
                      fontFamily: AdminTheme.fontFamily,
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                      color: Color(0xFF8A9391),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        const Text(
          'MODELO DE FUNCIONAMENTO',
          style: TextStyle(
            fontFamily: AdminTheme.fontFamily,
            fontSize: 11,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.4,
            color: Color(0xFF8B8B96),
          ),
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            _modeButton('Período único', HoursMode.single),
            const SizedBox(width: 8),
            _modeButton('Dois períodos', HoursMode.split),
          ],
        ),
        const SizedBox(height: 12),
        for (var i = 0; i < venueHoursDays.length; i++) ...[
          if (i > 0) const Divider(height: 1, color: Color(0xFFE8E8EE)),
          _dayRow(venueHoursDays[i].key, venueHoursDays[i].label),
        ],
      ],
    );
  }
}