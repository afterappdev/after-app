import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../core/network/api_client.dart';
import '../../data/admin_api.dart';
import '../../data/admin_evento.dart';

class EventoSectionState {
  EventoSectionState({required this.section});

  final AdminEventoSection section;
  final List<AdminEventoUser> users = [];
  final Map<String, bool> checkedByUserId = {};
  int total = 0;
  bool truncated = false;
}

class EventoController extends ChangeNotifier {
  EventoController(this.api);

  final AdminApi api;

  final List<EventoSectionState> sections = [];
  String? selectedSectionKey;
  String searchQuery = '';
  bool loading = false;
  String? error;
  String? pollSinceIso;
  Timer? _pollTimer;
  final Set<String> _toggling = {};

  bool isToggling(String userId, String sectionKey) =>
      _toggling.contains('$sectionKey:$userId');

  List<AdminEventoUser> visibleUsers(EventoSectionState state) {
    final q = searchQuery.trim().toLowerCase();
    if (q.isEmpty) return List<AdminEventoUser>.from(state.users);
    return state.users.where((user) {
      final haystack = [
        user.name,
        user.email,
        user.city,
        user.state,
      ].join(' ').toLowerCase();
      return haystack.contains(q);
    }).toList();
  }

  int checkedCount(EventoSectionState state) {
    return state.checkedByUserId.values.where((v) => v).length;
  }

  EventoSectionState? get selectedSection {
    final key = selectedSectionKey;
    if (key == null) return null;
    return _sectionFor(key);
  }

  void selectSection(String sectionKey) {
    if (selectedSectionKey == sectionKey) return;
    selectedSectionKey = sectionKey;
    searchQuery = '';
    notifyListeners();
  }

  void clearSelection() {
    if (selectedSectionKey == null && searchQuery.isEmpty) return;
    selectedSectionKey = null;
    searchQuery = '';
    notifyListeners();
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> load() async {
    loading = sections.isEmpty;
    error = null;
    notifyListeners();
    try {
      final defs = await api.eventoSections();
      sections
        ..clear()
        ..addAll(defs.map((s) => EventoSectionState(section: s)));
      await Future.wait([for (final s in sections) _loadSection(s)]);
      pollSinceIso = DateTime.now().toUtc().toIso8601String();
      _startPoll();
      final previous = selectedSectionKey;
      selectedSectionKey = previous != null &&
              sections.any((section) => section.section.key == previous)
          ? previous
          : null;
      error = null;
    } on ApiException catch (e) {
      error = e.message;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  Future<void> refresh() => load();

  void setSearchQuery(String value) {
    searchQuery = value;
    notifyListeners();
  }

  Future<void> toggleChecked({
    required String sectionKey,
    required String userId,
    required bool checked,
  }) async {
    final key = '$sectionKey:$userId';
    if (_toggling.contains(key)) return;
    _toggling.add(key);
    final state = _sectionFor(sectionKey);
    if (state != null) {
      state.checkedByUserId[userId] = checked;
      notifyListeners();
    }
    try {
      await api.eventoSetChecked(userId, checked: checked, section: sectionKey);
    } on ApiException catch (e) {
      if (state != null) {
        state.checkedByUserId[userId] = !checked;
        error = e.message;
        notifyListeners();
      }
    } finally {
      _toggling.remove(key);
      notifyListeners();
    }
  }

  EventoSectionState? _sectionFor(String sectionKey) {
    for (final state in sections) {
      if (state.section.key == sectionKey) return state;
    }
    return null;
  }

  Future<void> _loadSection(EventoSectionState state) async {
    final snapshot = await api.eventoUsers(section: state.section.key);
    _applySnapshot(state, snapshot);
  }

  void _applySnapshot(EventoSectionState state, AdminEventoSnapshot snapshot) {
    state.total = snapshot.total;
    state.truncated = snapshot.truncated;
    state.users
      ..clear()
      ..addAll(snapshot.items);
    state.checkedByUserId
      ..clear()
      ..addAll(snapshot.checks);
  }

  void _startPoll() {
    _pollTimer?.cancel();
    _pollTimer = Timer.periodic(const Duration(seconds: 5), (_) => _poll());
  }

  Future<void> _poll() async {
    final since = pollSinceIso;
    if (since == null || sections.isEmpty) return;
    try {
      for (final state in sections) {
        final feed = await api.eventoFeed(since: since, section: state.section.key);
        pollSinceIso = feed.serverTime.toUtc().toIso8601String();
        for (final user in feed.items) {
          final exists = state.users.any((u) => u.id == user.id);
          if (!exists) state.users.insert(0, user);
        }
        state.checkedByUserId.addAll(feed.checks);
      }
      notifyListeners();
    } on ApiException {
      // keep polling
    }
  }
}