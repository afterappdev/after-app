import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../../core/config/api_config.dart';
import '../../core/constants/publication_image.dart';
import '../../core/network/api_client.dart';
import '../auth/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/after_bottom_nav.dart';
import '../../core/widgets/after_logo.dart';
import 'buy_credits_screen.dart';
import 'credits_ui.dart';
import 'promotion_dialogs.dart';
import 'publication_draft.dart';
import 'publication_push_limits.dart';
import 'vip_push_timing.dart';

class CreditsScreen extends StatefulWidget {
  const CreditsScreen({super.key});

  @override
  State<CreditsScreen> createState() => _CreditsScreenState();
}

class _CreditsScreenState extends State<CreditsScreen> {
  bool _loading = true;
  bool _uploading = false;
  bool _publishing = false;
  String? _publishIdempotencyKey;
  String? _cancellingId;
  int _creditPerDay = 1;
  int _vipCreditPerDay = 1;
  PublicationBillingPlan _billingPlan = PublicationBillingPlan.common;
  final Map<String, VipPushTiming> _vipPushTimingByDate = {};
  String? _error;
  int _balance = 0;
  int _vipBalance = 0;
  List<dynamic> _history = [];
  String? _bannerUrl;
  DateTime _visibleMonth = DateTime(DateTime.now().year, DateTime.now().month);
  final Set<DateTime> _selectedDates = {};
  final _picker = ImagePicker();
  final _title = TextEditingController();
  final _description = TextEditingController();
  final _scroll = ScrollController();
  Timer? _vipPushClock;
  AuthController? _auth;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _auth = context.read<AuthController>();
      _auth!.addListener(_onVenueScopeChanged);
      _load();
    });
    _vipPushClock = Timer.periodic(const Duration(minutes: 1), (_) {
      if (!mounted || _billingPlan != PublicationBillingPlan.vip) return;
      setState(_syncVipPushTimingByDate);
    });
  }

  void _onVenueScopeChanged() {
    if (!mounted) return;
    setState(() {
      _bannerUrl = null;
      _selectedDates.clear();
      _history = [];
      _balance = 0;
      _vipBalance = 0;
    });
    _load();
  }

  @override
  void dispose() {
    _auth?.removeListener(_onVenueScopeChanged);
    _vipPushClock?.cancel();
    _title.dispose();
    _description.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _fillFromHistory(Map<String, dynamic> banner) {
    final draft = PublicationDraft.fromHistory(banner);
    setState(() {
      _bannerUrl = draft.imageUrl;
      _title.text = draft.title;
      _description.text = draft.description;
      _selectedDates.clear();
    });
    if (_scroll.hasClients) {
      _scroll.animateTo(
        0,
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOut,
      );
    }
    _snack('Revise os dados e escolha as novas datas.');
  }

  Future<void> _load() async {
    final auth = context.read<AuthController>();
    final scope = auth.venueDataGeneration;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = context.read<ApiClient>();
      final wallet = await api.get('/credits/wallet') as Map<String, dynamic>;
      final history = await api.get('/banners/history') as List<dynamic>;
      var perDay = 1;
      var vipPerDay = 1;
      try {
        final pricing = await api.get('/banners/pricing') as Map<String, dynamic>;
        final parsed = pricing['creditPerDisplayDay'];
        if (parsed is num && parsed > 0) perDay = parsed.round();
        final vipParsed = pricing['vipCreditPerDisplayDay'];
        if (vipParsed is num && vipParsed > 0) vipPerDay = vipParsed.round();
      } on ApiException {
        perDay = 1;
        vipPerDay = 1;
      }
      if (!mounted || !auth.isVenueScopeCurrent(scope)) return;
      setState(() {
        _balance = asInt(wallet['balance']);
        _vipBalance = asInt(wallet['vipBalance']);
        _creditPerDay = perDay;
        _vipCreditPerDay = vipPerDay;
        _history = history;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted || !auth.isVenueScopeCurrent(scope)) return;
      setState(() {
        _error = e.message;
        _loading = false;
      });
    }
  }

  void _snack(String message) {
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _openBuy() async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const BuyCreditsScreen()),
    );
    if (mounted) await _load();
  }

  Future<void> _pickBannerImage() async {
    final file = await _picker.pickImage(
      source: ImageSource.gallery,
      maxWidth: 1600,
      imageQuality: 85,
    );
    if (file == null) return;
    final bytes = await file.readAsBytes();
    if (!mounted) return;
    if (bytes.length > 10 * 1024 * 1024) {
      _snack('A imagem deve ter no máximo 10MB.');
      return;
    }
    final auth = context.read<AuthController>();
    final scope = auth.venueDataGeneration;
    final pinnedVenueId = auth.managingVenueId;
    final api = context.read<ApiClient>();
    setState(() => _uploading = true);
    try {
      final uploaded = await api.runWithActiveVenueHeader(
        pinnedVenueId,
        () => api.uploadImage(
          bytes: bytes,
          filename: file.name,
          mimeType: file.mimeType,
        ),
      );
      if (!mounted || !auth.isVenueScopeCurrent(scope)) return;
      setState(() => _bannerUrl = uploaded['url'] as String?);
    } on ApiException catch (e) {
      if (!mounted) return;
      _snack(e.message);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  void _toggleDay(DateTime day) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    if (day.isBefore(today)) return;
    setState(() {
      if (_selectedDates.any((d) => _sameDay(d, day))) {
        _selectedDates.removeWhere((d) => _sameDay(d, day));
      } else {
        _selectedDates.add(day);
      }
      _syncVipPushTimingByDate();
    });
  }

  void _syncVipPushTimingByDate() {
    if (_billingPlan != PublicationBillingPlan.vip) {
      _vipPushTimingByDate.clear();
      return;
    }
    final now = DateTime.now();
    final labels = _selectedDates.map(_fmt).toSet();
    _vipPushTimingByDate.removeWhere((key, _) => !labels.contains(key));
    for (final label in labels) {
      final options = allowedVipPushTimingsForDateLabel(label, now);
      if (options.isEmpty) {
        _vipPushTimingByDate.remove(label);
        continue;
      }
      final current = _vipPushTimingByDate[label];
      if (current == null || !options.contains(current)) {
        _vipPushTimingByDate[label] = options.first;
      }
    }
  }

  bool _vipPushSelectionReady() {
    if (_selectedDates.isEmpty) return false;
    final now = DateTime.now();
    for (final day in _selectedDates) {
      final label = _fmt(day);
      final timing = _vipPushTimingByDate[label];
      final options = allowedVipPushTimingsForDateLabel(label, now);
      if (timing == null || !options.contains(timing)) return false;
    }
    return true;
  }

  bool _sameDay(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;

  String _fmt(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  String _fmtBr(DateTime d) =>
      '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';

  String _newPublicationIdempotencyKey() {
    final random = Random.secure();
    final bytes = List<int>.generate(24, (_) => random.nextInt(256));
    final encoded = base64Url.encode(bytes).replaceAll(RegExp(r'[^A-Za-z0-9_-]'), 'x');
    return encoded.length >= 16 ? encoded.substring(0, 24) : encoded.padRight(16, 'x');
  }

  Future<void> _publishBanner() async {
    if (_publishing) return;
    if (_bannerUrl == null) {
      _snack('Selecione uma imagem da publicação.');
      return;
    }
    final title = _title.text.trim();
    final description = _description.text.trim();
    if (title.isEmpty) {
      _snack('Informe o título da promoção.');
      return;
    }
    if (description.isEmpty) {
      _snack('Informe uma breve descrição.');
      return;
    }
    if (title.length > PublicationPushLimits.titleMax) {
      _snack(
        'O título pode ter no máximo ${PublicationPushLimits.titleMax} caracteres para o aviso push.',
      );
      return;
    }
    if (description.length > PublicationPushLimits.descriptionMax) {
      _snack(
        'A descrição pode ter no máximo ${PublicationPushLimits.descriptionMax} caracteres para o aviso push.',
      );
      return;
    }
    if (_selectedDates.isEmpty) {
      _snack('Selecione ao menos uma data.');
      return;
    }
    final dayCount = _selectedDates.length;
    final isVip = _billingPlan == PublicationBillingPlan.vip;
    final cost = dayCount * (isVip ? _vipCreditPerDay : _creditPerDay);
    final available = isVip ? _vipBalance : _balance;
    if (isVip) {
      _syncVipPushTimingByDate();
      if (!_vipPushSelectionReady()) {
        _snack(
          'Escolha um horário de aviso push VIP para cada data. '
          'Se um horário expirou, selecione outra opção.',
        );
        return;
      }
    }

    if (available < cost) {
      if (isVip) {
        _snack('Saldo VIP insuficiente. É preciso $cost crédito(s) VIP.');
      } else {
        _snack('Saldo comum insuficiente. É preciso $cost crédito(s).');
      }
      await _openBuy();
      return;
    }

    final confirmed = await showPublishPromotionDialog(
      context,
      credits: cost,
      isVip: isVip,
      vipPushSummary: isVip && _vipPushSelectionReady()
          ? vipPushScheduleSummaryByDate(_vipPushTimingByDate)
          : null,
    );
    if (!confirmed || !mounted || _publishing) return;

    final auth = context.read<AuthController>();
    final scope = auth.venueDataGeneration;
    final pinnedVenueId = auth.managingVenueId;
    final idempotencyKey = _publishIdempotencyKey ??= _newPublicationIdempotencyKey();
    setState(() => _publishing = true);
    try {
      final dates = _selectedDates.map(_fmt).toList()..sort();
      final api = context.read<ApiClient>();
      await api.runWithActiveVenueHeader(
        pinnedVenueId,
        () => api.post(
        '/banners',
        headers: {'Idempotency-Key': idempotencyKey},
        body: {
          'imageUrl': _bannerUrl,
          'title': title,
          'description': description,
          if (isVip) ...{
            'vipDates': dates,
            'vipPublications': dates
                .map(
                  (date) => {
                    'date': date,
                    'pushTiming': vipPushTimingApiValue(_vipPushTimingByDate[date]!),
                  },
                )
                .toList(),
          } else ...{
            'dates': dates,
          },
        },
        ),
      );
      if (!mounted || !auth.isVenueScopeCurrent(scope)) return;
      setState(() {
        _bannerUrl = null;
        _selectedDates.clear();
        _title.clear();
        _description.clear();
        _billingPlan = PublicationBillingPlan.common;
        _vipPushTimingByDate.clear();
        _publishIdempotencyKey = null;
      });
      _snack(isVip ? 'Publicação VIP agendada na HOME.' : 'Publicação agendada na HOME.');
      await _load();
    } on ApiException catch (e) {
      if (!mounted || !auth.isVenueScopeCurrent(scope)) return;
      _snack(e.message);
    } finally {
      if (mounted) setState(() => _publishing = false);
    }
  }

  Future<void> _cancelBanner(String id) async {
    if (_cancellingId != null || id.isEmpty) return;
    final confirmed = await showDeletePromotionDialog(context);
    if (!confirmed || !mounted || _cancellingId != null) return;
    final auth = context.read<AuthController>();
    final scope = auth.venueDataGeneration;
    setState(() => _cancellingId = id);
    try {
      await context.read<ApiClient>().post('/banners/$id/cancel');
      if (!mounted || !auth.isVenueScopeCurrent(scope)) return;
      setState(() {
        _history = _history.map((item) {
          final map = Map<String, dynamic>.from(item as Map);
          if (map['id']?.toString() == id) map['status'] = 'CANCELLED';
          return map;
        }).toList();
      });
      _snack('Promoção excluída.');
    } on ApiException catch (e) {
      if (!mounted || !auth.isVenueScopeCurrent(scope)) return;
      _snack(e.message);
    } finally {
      if (mounted) setState(() => _cancellingId = null);
    }
  }

  void _onNavTap(int index) {
    if (index == 2) return;
    Navigator.of(context).pop(index);
  }

  @override
  Widget build(BuildContext context) {
    final sortedDates = _selectedDates.toList()..sort();
    final isVipPlan = _billingPlan == PublicationBillingPlan.vip;
    final cost = sortedDates.length * (isVipPlan ? _vipCreditPerDay : _creditPerDay);

    return Scaffold(
      backgroundColor: kCreditsBg,
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 430),
            child: Column(
              children: [
                Expanded(
                  child: _loading
                      ? const Center(child: CircularProgressIndicator(color: kCreditsAccent))
                      : _error != null
                          ? Center(
                              child: Padding(
                                padding: const EdgeInsets.all(24),
                                child: Text(
                                  _error!,
                                  textAlign: TextAlign.center,
                                  style: const TextStyle(fontFamily: AppTheme.fontFamily),
                                ),
                              ),
                            )
                          : RefreshIndicator(
                              color: kCreditsAccent,
                              onRefresh: _load,
                              child: ListView(
                                controller: _scroll,
                                padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
                                children: [
                                  Row(
                                    crossAxisAlignment: CrossAxisAlignment.center,
                                    children: [
                                      Image.asset(
                                        AfterLogo.assetPath,
                                        height: 32,
                                        filterQuality: FilterQuality.high,
                                      ),
                                      Expanded(
                                        child: Align(
                                          alignment: Alignment.centerRight,
                                          child: PublicationWalletBadge(
                                            commonBalance: _balance,
                                            vipBalance: _vipBalance,
                                            onBuy: _openBuy,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 28),
                                  const Text(
                                    'Nova publicação',
                                    style: TextStyle(
                                      fontFamily: AppTheme.fontFamily,
                                      fontWeight: FontWeight.w800,
                                      fontSize: 22,
                                      color: kCreditsInk,
                                    ),
                                  ),
                                  const SizedBox(height: 6),
                                  const Text(
                                    'Faça o upload da sua imagem e escolha quando deseja publicar',
                                    style: TextStyle(
                                      fontFamily: AppTheme.fontFamily,
                                      fontSize: 13,
                                      height: 1.35,
                                      color: kCreditsMuted,
                                    ),
                                  ),
                                  const SizedBox(height: 22),
                                  const Text(
                                    '1. Upload da imagem',
                                    style: TextStyle(
                                      fontFamily: AppTheme.fontFamily,
                                      fontWeight: FontWeight.w700,
                                      fontSize: 14,
                                      color: kCreditsInk,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  GestureDetector(
                                    onTap: _uploading ? null : _pickBannerImage,
                                    child: DashedRoundedBorder(
                                      child: SizedBox(
                                        width: double.infinity,
                                        child: AspectRatio(
                                          aspectRatio: PublicationImage.aspectRatio,
                                          child: ClipRRect(
                                          borderRadius: BorderRadius.circular(16),
                                          child: _uploading
                                              ? const Center(
                                                  child: CircularProgressIndicator(color: kCreditsAccent),
                                                )
                                              : _bannerUrl == null
                                                  ? Padding(
                                                      padding: const EdgeInsets.symmetric(
                                                        horizontal: 12,
                                                        vertical: 16,
                                                      ),
                                                      child: Column(
                                                        mainAxisSize: MainAxisSize.min,
                                                        mainAxisAlignment: MainAxisAlignment.center,
                                                        children: [
                                                          const Icon(
                                                            Icons.cloud_upload_outlined,
                                                            color: kCreditsAccent,
                                                            size: 36,
                                                          ),
                                                          const SizedBox(height: 10),
                                                          const Text(
                                                            'Toque para selecionar uma imagem',
                                                            textAlign: TextAlign.center,
                                                            style: TextStyle(
                                                              fontFamily: AppTheme.fontFamily,
                                                              fontWeight: FontWeight.w600,
                                                              fontSize: 13,
                                                              color: kCreditsInk,
                                                            ),
                                                          ),
                                                          const SizedBox(height: 4),
                                                          const Text(
                                                            PublicationImage.uploadFormatHint,
                                                            textAlign: TextAlign.center,
                                                            style: TextStyle(
                                                              fontFamily: AppTheme.fontFamily,
                                                              fontSize: 11,
                                                              color: kCreditsMuted,
                                                            ),
                                                          ),
                                                          const SizedBox(height: 4),
                                                          const Text(
                                                            PublicationImage.uploadSizeHint,
                                                            textAlign: TextAlign.center,
                                                            style: TextStyle(
                                                              fontFamily: AppTheme.fontFamily,
                                                              fontSize: 11,
                                                              fontWeight: FontWeight.w600,
                                                              color: kCreditsAccent,
                                                            ),
                                                          ),
                                                        ],
                                                      ),
                                                    )
                                                  : Stack(
                                                        fit: StackFit.expand,
                                                        children: [
                                                          const ColoredBox(color: kCreditsSoft),
                                                          Image.network(
                                                            ApiConfig.resolveMediaUrl(_bannerUrl),
                                                            fit: BoxFit.contain,
                                                          ),
                                                          const Positioned(
                                                            right: 10,
                                                            top: 10,
                                                            child: CircleAvatar(
                                                              radius: 14,
                                                              backgroundColor: Colors.white,
                                                              child: Icon(Icons.edit_outlined, size: 16, color: kCreditsAccent),
                                                            ),
                                                          ),
                                                        ],
                                                      ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                  const SizedBox(height: 22),
                                  const Text(
                                    '2. Título e descrição',
                                    style: TextStyle(
                                      fontFamily: AppTheme.fontFamily,
                                      fontWeight: FontWeight.w700,
                                      fontSize: 14,
                                      color: kCreditsInk,
                                    ),
                                  ),
                                  const SizedBox(height: 6),
                                  const Text(
                                    'No aviso push do app consumidor: ícone After, seu título e '
                                    'descrição completos e a logo do estabelecimento.',
                                    style: TextStyle(
                                      fontFamily: AppTheme.fontFamily,
                                      fontSize: 12,
                                      height: 1.35,
                                      color: Color(0xFF8B8B96),
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  CreditsField(
                                    label: 'Título da promoção',
                                    controller: _title,
                                    hint: 'Ex.: Chope em dobro até 20h',
                                    maxLength: PublicationPushLimits.titleMax,
                                    helper:
                                        'Máx. ${PublicationPushLimits.titleMax} caracteres no aviso.',
                                  ),
                                  const SizedBox(height: 12),
                                  CreditsField(
                                    label: 'Breve descrição',
                                    controller: _description,
                                    hint: 'Conte o que o cliente vai encontrar',
                                    maxLength: PublicationPushLimits.descriptionMax,
                                    maxLines: 3,
                                    helper:
                                        'Máx. ${PublicationPushLimits.descriptionMax} caracteres no aviso.',
                                    keyboardType: TextInputType.multiline,
                                  ),
                                  const SizedBox(height: 22),
                                  const Text(
                                    'Tipo de publicação',
                                    style: TextStyle(
                                      fontFamily: AppTheme.fontFamily,
                                      fontWeight: FontWeight.w700,
                                      fontSize: 14,
                                      color: kCreditsInk,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  PublicationPlanSelector(
                                    plan: _billingPlan,
                                    commonBalance: _balance,
                                    vipBalance: _vipBalance,
                                    onPlanChanged: (plan) => setState(() {
                                      _billingPlan = plan;
                                      _syncVipPushTimingByDate();
                                    }),
                                  ),
                                  const SizedBox(height: 22),
                                  const Text(
                                    '3. Selecionar data',
                                    style: TextStyle(
                                      fontFamily: AppTheme.fontFamily,
                                      fontWeight: FontWeight.w700,
                                      fontSize: 14,
                                      color: kCreditsInk,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  Container(
                                    padding: const EdgeInsets.fromLTRB(14, 12, 14, 8),
                                    decoration: BoxDecoration(
                                      color: Colors.white,
                                      borderRadius: BorderRadius.circular(16),
                                      border: Border.all(color: const Color(0xFFE4E4EA)),
                                    ),
                                    child: Column(
                                      children: [
                                        Row(
                                          children: [
                                            const Icon(Icons.calendar_today_outlined, size: 18, color: kCreditsMuted),
                                            const SizedBox(width: 10),
                                            Expanded(
                                              child: Text(
                                                sortedDates.isEmpty
                                                    ? 'Selecione a data'
                                                    : sortedDates.map(_fmtBr).join(', '),
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: TextStyle(
                                                  fontFamily: AppTheme.fontFamily,
                                                  fontSize: 13,
                                                  fontWeight: sortedDates.isEmpty ? FontWeight.w500 : FontWeight.w600,
                                                  color: sortedDates.isEmpty ? kCreditsMuted : kCreditsInk,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        const Divider(height: 20),
                                        _MonthCalendar(
                                          month: _visibleMonth,
                                          selected: _selectedDates,
                                          onPrev: () => setState(() {
                                            _visibleMonth = DateTime(_visibleMonth.year, _visibleMonth.month - 1);
                                          }),
                                          onNext: () => setState(() {
                                            _visibleMonth = DateTime(_visibleMonth.year, _visibleMonth.month + 1);
                                          }),
                                          onToggle: _toggleDay,
                                        ),
                                      ],
                                    ),
                                  ),
                                  if (isVipPlan && sortedDates.isNotEmpty) ...[
                                    const SizedBox(height: 18),
                                    VipPushTimingSelector(
                                      dateLabels: sortedDates.map(_fmt).toList(),
                                      selectedByDate: _vipPushTimingByDate,
                                      onSelected: (date, timing) => setState(
                                        () => _vipPushTimingByDate[date] = timing,
                                      ),
                                      now: DateTime.now(),
                                    ),
                                  ],
                                  if (cost > 0) ...[
                                    const SizedBox(height: 12),
                                    Text(
                                      isVipPlan
                                          ? 'Custo: $cost crédito${cost == 1 ? '' : 's'} VIP  •  Destaque na Home + push na cidade'
                                          : 'Custo: $cost crédito${cost == 1 ? '' : 's'} comum  •  1 crédito = 1 dia na HOME',
                                      textAlign: TextAlign.center,
                                      style: TextStyle(
                                        fontFamily: AppTheme.fontFamily,
                                        fontSize: 12,
                                        color: isVipPlan ? AppTheme.accentPurple : kCreditsMuted,
                                        fontWeight: isVipPlan ? FontWeight.w600 : FontWeight.w400,
                                      ),
                                    ),
                                  ],
                                  const SizedBox(height: 20),
                                  CreditsPurpleButton(
                                    label: 'Postar publicação',
                                    loading: _publishing,
                                    onPressed: _publishBanner,
                                  ),
                                  const SizedBox(height: 8),
                                  Text(
                                    isVipPlan
                                        ? 'A promoção VIP entra na Home na data de vigência; o aviso push segue o horário escolhido.'
                                        : 'A publicação será agendada para a data selecionada.',
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontFamily: AppTheme.fontFamily,
                                      fontSize: 11,
                                      color: kCreditsMuted,
                                    ),
                                  ),
                                  const SizedBox(height: 28),
                                  const Text(
                                    'Publicações anteriores',
                                    style: TextStyle(
                                      fontFamily: AppTheme.fontFamily,
                                      fontWeight: FontWeight.w800,
                                      fontSize: 16,
                                      color: kCreditsInk,
                                    ),
                                  ),
                                  const SizedBox(height: 10),
                                  if (_history.isEmpty)
                                    const Padding(
                                      padding: EdgeInsets.only(top: 12),
                                      child: Text(
                                        'Nenhuma publicação ainda.',
                                        textAlign: TextAlign.center,
                                        style: TextStyle(fontFamily: AppTheme.fontFamily, color: kCreditsMuted),
                                      ),
                                    )
                                  else
                                    ..._history.take(8).map((item) {
                                      final banner = item as Map<String, dynamic>;
                                      final schedules = (banner['schedules'] as List<dynamic>?) ?? [];
                                      final dates = schedules
                                          .map((s) => (s as Map)['displayDate']?.toString().split('T').first ?? '')
                                          .where((d) => d.isNotEmpty)
                                          .map((raw) {
                                            final p = DateTime.tryParse(raw);
                                            if (p == null) return raw;
                                            return '${p.day.toString().padLeft(2, '0')}/${p.month.toString().padLeft(2, '0')}';
                                          })
                                          .join(', ');
                                      final image = ApiConfig.resolveMediaUrl(banner['imageUrl']?.toString());
                                      return Container(
                                        margin: const EdgeInsets.only(bottom: 10),
                                        padding: const EdgeInsets.all(10),
                                        decoration: BoxDecoration(
                                          color: Colors.white,
                                          borderRadius: BorderRadius.circular(14),
                                        ),
                                        child: Row(
                                          children: [
                                            ClipRRect(
                                              borderRadius: BorderRadius.circular(8),
                                              child: SizedBox(
                                                width: PublicationImage.thumbWidth,
                                                height: PublicationImage.thumbHeight,
                                                child: image.isEmpty
                                                    ? const ColoredBox(
                                                        color: kCreditsSoft,
                                                        child: Icon(Icons.image_outlined),
                                                      )
                                                    : ColoredBox(
                                                        color: kCreditsSoft,
                                                        child: Image.network(
                                                          image,
                                                          fit: BoxFit.contain,
                                                        ),
                                                      ),
                                              ),
                                            ),
                                            const SizedBox(width: 12),
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment: CrossAxisAlignment.start,
                                                children: [
                                                  Text(
                                                    banner['title']?.toString().trim().isNotEmpty == true
                                                        ? banner['title'].toString()
                                                        : (dates.isEmpty ? 'Sem datas' : dates),
                                                    maxLines: 1,
                                                    overflow: TextOverflow.ellipsis,
                                                    style: const TextStyle(
                                                      fontFamily: AppTheme.fontFamily,
                                                      fontWeight: FontWeight.w700,
                                                      fontSize: 13,
                                                      color: kCreditsInk,
                                                    ),
                                                  ),
                                                  Text(
                                                    dates.isEmpty
                                                        ? 'Custo: ${banner['creditsCost']} crédito(s)'
                                                        : '$dates  •  ${banner['creditsCost']} crédito(s)',
                                                    maxLines: 1,
                                                    overflow: TextOverflow.ellipsis,
                                                    style: const TextStyle(
                                                      fontFamily: AppTheme.fontFamily,
                                                      fontSize: 12,
                                                      color: kCreditsMuted,
                                                    ),
                                                  ),
                                                  if (banner['status']?.toString() == 'CANCELLED')
                                                    const Text(
                                                      'Cancelada',
                                                      style: TextStyle(
                                                        fontFamily: AppTheme.fontFamily,
                                                        fontWeight: FontWeight.w700,
                                                        fontSize: 12,
                                                        color: Color(0xFFB42318),
                                                      ),
                                                    ),
                                                ],
                                              ),
                                            ),
                                            if (_cancellingId == banner['id']?.toString())
                                              const SizedBox(
                                                width: 18,
                                                height: 18,
                                                child: CircularProgressIndicator(strokeWidth: 2),
                                              )
                                            else
                                              PopupMenuButton<String>(
                                                key: ValueKey('publication-actions-${banner['id']}'),
                                                tooltip: 'Ações da publicação',
                                                icon: const Icon(Icons.more_vert, color: kCreditsMuted),
                                                onSelected: (value) {
                                                  if (value == 'republish') {
                                                    _fillFromHistory(banner);
                                                  } else if (value == 'cancel') {
                                                    _cancelBanner(banner['id']?.toString() ?? '');
                                                  }
                                                },
                                                itemBuilder: (context) => [
                                                  const PopupMenuItem(
                                                    value: 'republish',
                                                    child: Text('Publicar novamente'),
                                                  ),
                                                  if (banner['status']?.toString() != 'CANCELLED')
                                                    const PopupMenuItem(
                                                      value: 'cancel',
                                                      child: Text('Excluir promoção'),
                                                    ),
                                                ],
                                              ),
                                          ],
                                        ),
                                      );
                                    }),
                                ],
                              ),
                            ),
                ),
                AfterBottomNav(index: 2, onTap: _onNavTap),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _MonthCalendar extends StatelessWidget {
  const _MonthCalendar({
    required this.month,
    required this.selected,
    required this.onPrev,
    required this.onNext,
    required this.onToggle,
  });

  final DateTime month;
  final Set<DateTime> selected;
  final VoidCallback onPrev;
  final VoidCallback onNext;
  final ValueChanged<DateTime> onToggle;

  bool _sameDay(DateTime a, DateTime b) =>
      a.year == b.year && a.month == b.month && a.day == b.day;

  @override
  Widget build(BuildContext context) {
    final first = DateTime(month.year, month.month, 1);
    final daysInMonth = DateTime(month.year, month.month + 1, 0).day;
    final startWeekday = first.weekday % 7;
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final cells = startWeekday + daysInMonth;
    final rows = ((cells + 6) ~/ 7);

    return Column(
      children: [
        Row(
          children: [
            IconButton(
              onPressed: onPrev,
              icon: const Icon(Icons.chevron_left, color: kCreditsInk),
            ),
            Expanded(
              child: Text(
                '${kMonthNames[month.month - 1]} ${month.year}',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontFamily: AppTheme.fontFamily,
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                  color: kCreditsInk,
                ),
              ),
            ),
            IconButton(
              onPressed: onNext,
              icon: const Icon(Icons.chevron_right, color: kCreditsInk),
            ),
          ],
        ),
        const Row(
          children: [
            _Dow('D'),
            _Dow('S'),
            _Dow('T'),
            _Dow('Q'),
            _Dow('Q'),
            _Dow('S'),
            _Dow('S'),
          ],
        ),
        const SizedBox(height: 4),
        for (var r = 0; r < rows; r++)
          Row(
            children: [
              for (var c = 0; c < 7; c++)
                Expanded(
                  child: Builder(
                    builder: (_) {
                      final index = r * 7 + c;
                      final dayNum = index - startWeekday + 1;
                      if (dayNum < 1 || dayNum > daysInMonth) {
                        return const SizedBox(height: 36);
                      }
                      final date = DateTime(month.year, month.month, dayNum);
                      final isPast = date.isBefore(today);
                      final isSelected = selected.any((d) => _sameDay(d, date));
                      return GestureDetector(
                        onTap: isPast ? null : () => onToggle(date),
                        child: Container(
                          height: 36,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: isSelected ? kCreditsAccent : Colors.transparent,
                            shape: BoxShape.circle,
                          ),
                          child: Text(
                            '$dayNum',
                            style: TextStyle(
                              fontFamily: AppTheme.fontFamily,
                              fontSize: 13,
                              fontWeight: isSelected ? FontWeight.w700 : FontWeight.w500,
                              color: isPast
                                  ? const Color(0xFFC9C9D0)
                                  : isSelected
                                      ? Colors.white
                                      : kCreditsInk,
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
      ],
    );
  }
}

class _Dow extends StatelessWidget {
  const _Dow(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Text(
        text,
        textAlign: TextAlign.center,
        style: const TextStyle(
          fontFamily: AppTheme.fontFamily,
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: kCreditsMuted,
        ),
      ),
    );
  }
}
