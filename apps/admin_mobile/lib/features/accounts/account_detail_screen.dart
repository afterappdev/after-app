import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/config/api_config.dart';
import '../../core/formatters/admin_formatters.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/admin_theme.dart';
import '../../core/widgets/status_body.dart';
import '../../data/admin_account.dart';
import '../../data/admin_api.dart';
import 'admin_publication_screen.dart';

class AccountDetailScreen extends StatefulWidget {
  const AccountDetailScreen({super.key, required this.id});

  final String id;

  @override
  State<AccountDetailScreen> createState() => _AccountDetailScreenState();
}

class _AccountDetailScreenState extends State<AccountDetailScreen> {
  AdminAccountDetail? data;
  String? error;
  bool loading = true;
  bool deleting = false;
  bool converting = false;
  String? _venueActionId;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final detail = await context.read<AdminApi>().account(widget.id);
      if (!mounted) return;
      setState(() {
        data = detail;
        loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        error = e.toString();
        loading = false;
      });
    }
  }

  Future<void> _confirmConvert(AdminAccountDetail account) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Converter em usuário comum?'),
        content: const Text(
          'A conta deixa de ser estabelecimento. O local criado nesse cadastro sai do aplicativo e a pessoa precisa entrar de novo. Compras, publicações ou avaliações impedem a conversão.',
        ),
        actions: [
          TextButton(
            key: const Key('admin-convert-cancel'),
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancelar'),
          ),
          FilledButton(
            key: const Key('admin-convert-confirm'),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Converter'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => converting = true);
    try {
      await context.read<AdminApi>().convertAccountToUser(account.id);
      if (!mounted) return;
      await _load();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Conta convertida em usuário comum.')),
      );
    } catch (e) {
      if (!mounted) return;
      final message = e is ApiException
          ? e.message
          : 'Não foi possível converter a conta.';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(message)),
      );
    } finally {
      if (mounted) setState(() => converting = false);
    }
  }

  Future<void> _confirmDelete(AdminAccountDetail account) async {
    final venueWarning = account.role == 'VENUE' || account.venue != null
        ? '\n\nEstabelecimento, saldo, compras e dados relacionados também poderão ser removidos.'
        : '';
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Excluir conta?'),
        content: Text(
          'Esta ação é permanente e não poderá ser desfeita.$venueWarning',
        ),
        actions: [
          TextButton(
            key: const Key('admin-delete-cancel'),
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancelar'),
          ),
          FilledButton(
            key: const Key('admin-delete-confirm'),
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFFB3261E),
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Excluir definitivamente'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => deleting = true);
    try {
      await context.read<AdminApi>().deleteAccount(account.id);
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (e) {
      if (!mounted) return;
      setState(() => deleting = false);
      final message = e is ApiException
          ? e.message
          : 'Não foi possível excluir a conta.';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(message)),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Conta')),
      body: loading
          ? const StatusBody.loading()
          : error != null
          ? StatusBody.error(message: error!, onRetry: _load)
          : _body(data!),
    );
  }

  Future<void> _setVenuePublicListing(
    AdminVenueSummary venue, {
    required bool list,
  }) async {
    setState(() => _venueActionId = venue.id);
    final api = context.read<AdminApi>();
    try {
      if (list) {
        await api.authorizeVenuePublication(venue.id);
      } else {
        await api.revokeVenuePublication(venue.id);
      }
      await _load();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            list
                ? 'Local visível na lista pública do app.'
                : 'Local oculto da lista pública do app.',
          ),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      final message = e is ApiException
          ? e.message
          : 'Não foi possível atualizar a publicação.';
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(message)),
      );
    } finally {
      if (mounted) {
        setState(() => _venueActionId = null);
      }
    }
  }

  Widget _body(AdminAccountDetail account) {
    final venues = account.managedVenues;
    final pending = account.pendingDeletion;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (pending != null) ...[
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: AdminTheme.orange.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(AdminTheme.radiusLg),
              border: Border.all(color: AdminTheme.orange.withValues(alpha: 0.35)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Exclusão em andamento',
                  style: TextStyle(fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 6),
                Text(
                  'Pedido em ${formatDateTime(pending.requestedAt)}. '
                  'O link de confirmação expira em ${formatDateTime(pending.expiresAt)}.',
                  style: const TextStyle(fontSize: 13, height: 1.35),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
        ],
        AdminCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: _AccountAvatar(
                  name: account.name,
                  imageUrl: account.avatarUrl,
                ),
              ),
              const SizedBox(height: 16),
              _row('Nome', account.name),
              _row('E-mail', account.email),
              _row('Tipo', roleLabel(account.role)),
              if (account.role == 'USER')
                _row('Faixa etária', ageBandLabel(account.ageBand)),
              _row('Cidade', '${account.city} / ${account.state}'),
              _row('Cadastro', formatDateTime(account.createdAt)),
            ],
          ),
        ),
        for (var i = 0; i < venues.length; i++) ...[
          const SizedBox(height: 16),
          _VenueListingCard(
            venue: venues[i],
            multiVenue: venues.length > 1,
            busy: _venueActionId == venues[i].id,
            onHide: () => _setVenuePublicListing(venues[i], list: false),
            onPublish: () => _setVenuePublicListing(venues[i], list: true),
            onCreatePublication: () {
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => AdminPublicationScreen(venue: venues[i]),
                ),
              );
            },
          ),
        ],
        if (account.role == 'VENUE') ...[
          const SizedBox(height: 24),
          OutlinedButton(
            key: const Key('admin-convert-to-user'),
            onPressed: converting || deleting
                ? null
                : () => _confirmConvert(account),
            child: Text(
              converting ? 'Convertendo...' : 'Converter em usuário comum',
            ),
          ),
        ],
        if (account.role != 'ADMIN') ...[
          const SizedBox(height: 12),
          FilledButton(
            key: const Key('admin-delete-account'),
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xFFB3261E),
              foregroundColor: Colors.white,
              disabledBackgroundColor: const Color(0xFFB3261E).withValues(
                alpha: 0.5,
              ),
            ),
            onPressed: deleting || converting ? null : () => _confirmDelete(account),
            child: Text(deleting ? 'Excluindo...' : 'Excluir conta'),
          ),
        ],
      ],
    );
  }

  Widget _row(String label, String value) {
    return _detailRow(label, value);
  }
}

class _AccountAvatar extends StatelessWidget {
  const _AccountAvatar({required this.name, required this.imageUrl});

  final String name;
  final String? imageUrl;

  @override
  Widget build(BuildContext context) {
    const size = 128.0;
    final resolved = ApiConfig.resolveMediaUrl(imageUrl) ?? '';
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: AdminTheme.orange.withValues(alpha: 0.12),
        border: Border.all(color: Colors.white, width: 4),
        boxShadow: AdminTheme.cardShadow,
      ),
      clipBehavior: Clip.antiAlias,
      child: resolved.isNotEmpty
          ? Image.network(
              resolved,
              key: const Key('admin-account-avatar'),
              width: size,
              height: size,
              fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => _fallback(name),
            )
          : _fallback(name),
    );
  }

  Widget _fallback(String name) {
    final parts = name.trim().split(RegExp(r'\s+'));
    final initials = parts.isEmpty || parts.first.isEmpty
        ? '?'
        : parts.length == 1
            ? parts.first[0].toUpperCase()
            : '${parts.first[0].toUpperCase()}${parts[1][0].toUpperCase()}';
    return Center(
      child: Text(
        initials,
        style: const TextStyle(
          fontSize: 40,
          fontWeight: FontWeight.w800,
          color: AdminTheme.orange,
        ),
      ),
    );
  }
}

Widget _detailRow(String label, String value) {
  return Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(
            color: AdminTheme.muted,
            fontWeight: FontWeight.w600,
            fontSize: 12,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          value,
          style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
        ),
      ],
    ),
  );
}

class _VenueListingCard extends StatelessWidget {
  const _VenueListingCard({
    required this.venue,
    required this.multiVenue,
    required this.busy,
    required this.onHide,
    required this.onPublish,
    required this.onCreatePublication,
  });

  final AdminVenueSummary venue;
  final bool multiVenue;
  final bool busy;
  final VoidCallback onHide;
  final VoidCallback onPublish;
  final VoidCallback onCreatePublication;

  @override
  Widget build(BuildContext context) {
    final visible = venue.visibleInPublicList;
    final listed = venue.isListedForGuests;
    final statusColor = visible ? AdminTheme.green : AdminTheme.muted;
    final statusLabel = visible
        ? 'Visível para usuários do app'
        : venue.moderationHidden
        ? 'Oculto (moderação)'
        : !venue.publicacaoAutorizada
        ? 'Oculto da lista pública'
        : 'Oculto (cadastro incompleto)';

    return AdminCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            multiVenue ? venue.name : 'Estabelecimento',
            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
          ),
          const SizedBox(height: 8),
          Text(
            statusLabel,
            style: TextStyle(
              color: statusColor,
              fontWeight: FontWeight.w700,
              fontSize: 13,
            ),
          ),
          const SizedBox(height: 12),
          _detailRow('Nome', venue.name),
          if (venue.category != null && venue.category!.isNotEmpty)
            _detailRow('Categoria', venue.category!),
          _detailRow('Cidade', '${venue.city} / ${venue.state}'),
          _detailRow('Saldo de créditos', formatCount(venue.creditBalance)),
          if (venue.description != null && venue.description!.isNotEmpty)
            _detailRow('Descrição', venue.description!),
          if (venue.missingForProfile.isNotEmpty) ...[
            const SizedBox(height: 4),
            const Text(
              'Pendências do perfil',
              style: TextStyle(
                color: AdminTheme.muted,
                fontWeight: FontWeight.w600,
                fontSize: 12,
              ),
            ),
            const SizedBox(height: 6),
            ...venue.missingForProfile.map(
              (gap) => Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text(
                  '• $gap',
                  style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
            ),
          ],
          const SizedBox(height: 16),
          FilledButton(
            onPressed: onCreatePublication,
            child: const Text('Criar publicação'),
          ),
          const SizedBox(height: 8),
          if (listed || venue.publicacaoAutorizada)
            OutlinedButton(
              onPressed: busy ? null : onHide,
              child: Text(busy ? 'Aguarde...' : 'Ocultar da lista pública'),
            )
          else
            FilledButton(
              onPressed: busy ? null : onPublish,
              child: Text(busy ? 'Aguarde...' : 'Publicar na lista'),
            ),
        ],
      ),
    );
  }
}
