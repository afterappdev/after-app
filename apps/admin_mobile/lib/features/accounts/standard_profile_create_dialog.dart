import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/network/api_client.dart';
import '../../data/admin_api.dart';

class StandardProfileCreateDraft {
  const StandardProfileCreateDraft({
    required this.name,
    required this.city,
    required this.state,
    required this.category,
    required this.address,
  });

  final String name;
  final String city;
  final String state;
  final String category;
  final String address;
}

Future<StandardProfileCreateDraft?> showStandardProfileCreateDialog(
  BuildContext context,
) {
  return showDialog<StandardProfileCreateDraft>(
    context: context,
    builder: (ctx) => const _StandardProfileCreateDialog(),
  );
}

class _StandardProfileCreateDialog extends StatefulWidget {
  const _StandardProfileCreateDialog();

  @override
  State<_StandardProfileCreateDialog> createState() =>
      _StandardProfileCreateDialogState();
}

class _StandardProfileCreateDialogState
    extends State<_StandardProfileCreateDialog> {
  final _name = TextEditingController();
  final _address = TextEditingController();
  final _cityQuery = TextEditingController();

  String? _selectedCity;
  String? _selectedUf;
  String? _category;
  List<Map<String, dynamic>> _cityResults = [];
  List<String> _categories = [];
  String? _locationsError;
  String? _formError;
  var _searchingCities = false;
  var _loadingCategories = true;
  var _citySearchGen = 0;
  Timer? _cityDebounce;

  @override
  void initState() {
    super.initState();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_categories.isEmpty && _loadingCategories) {
      _loadCategories();
    }
  }

  @override
  void dispose() {
    _cityDebounce?.cancel();
    _name.dispose();
    _address.dispose();
    _cityQuery.dispose();
    super.dispose();
  }

  Future<void> _loadCategories() async {
    try {
      final rows = await context.read<AdminApi>().listVenueCategories();
      if (!mounted) return;
      setState(() {
        _categories = rows;
        _loadingCategories = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _formError = e.message;
        _loadingCategories = false;
      });
    }
  }

  String get _cityLabel {
    if (_selectedCity == null || _selectedCity!.isEmpty) return '';
    final uf = _selectedUf?.trim() ?? '';
    return uf.isEmpty ? _selectedCity! : '$_selectedCity, $uf';
  }

  Future<void> _searchCities(String query) async {
    final gen = ++_citySearchGen;
    setState(() {
      _searchingCities = true;
      _locationsError = null;
    });
    try {
      final rows = await context.read<AdminApi>().searchLocationCities(query);
      if (!mounted || gen != _citySearchGen) return;
      setState(() {
        _cityResults = rows;
        _searchingCities = false;
      });
    } on ApiException catch (e) {
      if (!mounted || gen != _citySearchGen) return;
      setState(() {
        _cityResults = [];
        _searchingCities = false;
        _locationsError = e.message;
      });
    }
  }

  void _onCityQueryChanged(String value) {
    _cityDebounce?.cancel();
    if (_selectedCity != null && value.trim() == _cityLabel) return;
    setState(() {
      _selectedCity = null;
      _selectedUf = null;
      _formError = null;
    });
    if (value.trim().isEmpty) {
      _citySearchGen++;
      setState(() {
        _cityResults = [];
        _searchingCities = false;
        _locationsError = null;
      });
      return;
    }
    _cityDebounce = Timer(const Duration(milliseconds: 280), () {
      _searchCities(value);
    });
  }

  void _selectCity(Map<String, dynamic> city) {
    final name = city['name']?.toString().trim() ?? '';
    final uf = city['uf']?.toString().trim() ?? '';
    if (name.isEmpty || uf.isEmpty) return;
    _cityDebounce?.cancel();
    _citySearchGen++;
    final label = '$name, $uf';
    setState(() {
      _selectedCity = name;
      _selectedUf = uf;
      _cityResults = [];
      _searchingCities = false;
      _locationsError = null;
      _cityQuery.value = TextEditingValue(
        text: label,
        selection: TextSelection.collapsed(offset: label.length),
      );
    });
    FocusScope.of(context).unfocus();
  }

  void _submit() {
    final name = _name.text.trim();
    final city = _selectedCity?.trim() ?? '';
    final state = _selectedUf?.trim().toUpperCase() ?? '';
    final category = _category?.trim() ?? '';
    if (name.length < 2) {
      setState(() => _formError = 'Informe o nome do local.');
      return;
    }
    if (city.isEmpty || state.length < 2) {
      setState(() => _formError = 'Selecione cidade e UF na lista.');
      return;
    }
    if (category.isEmpty) {
      setState(() => _formError = 'Selecione a categoria.');
      return;
    }
    Navigator.of(context).pop(
      StandardProfileCreateDraft(
        name: name,
        city: city,
        state: state,
        category: category,
        address: _address.text.trim(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final categoryField = _loadingCategories
        ? const LinearProgressIndicator()
        : DropdownButtonFormField<String>(
            initialValue: _category != null && _categories.contains(_category)
                ? _category
                : null,
            isExpanded: true,
            decoration: const InputDecoration(
              labelText: 'Categoria',
              border: OutlineInputBorder(),
            ),
            hint: const Text('Selecione a categoria'),
            items: _categories
                .map(
                  (item) => DropdownMenuItem<String>(
                    value: item,
                    child: Text(item, overflow: TextOverflow.ellipsis),
                  ),
                )
                .toList(),
            onChanged: (value) => setState(() {
              _category = value;
              _formError = null;
            }),
          );

    return AlertDialog(
      title: const Text('Novo perfil padrão'),
      content: SizedBox(
        width: 420,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (_formError != null) ...[
                Text(
                  _formError!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
                const SizedBox(height: 8),
              ],
              TextField(
                controller: _name,
                textCapitalization: TextCapitalization.words,
                decoration: const InputDecoration(
                  labelText: 'Nome',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              if (_locationsError != null) ...[
                Text(
                  _locationsError!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
                const SizedBox(height: 8),
              ],
              TextField(
                controller: _cityQuery,
                textCapitalization: TextCapitalization.words,
                onChanged: _onCityQueryChanged,
                decoration: InputDecoration(
                  labelText: 'Cidade',
                  hintText: 'Digite para buscar (nome + UF)',
                  border: const OutlineInputBorder(),
                  suffixIcon: _searchingCities
                      ? const Padding(
                          padding: EdgeInsets.all(12),
                          child: SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                        )
                      : _selectedCity != null
                          ? Icon(
                              Icons.check_circle_outline,
                              color: const Color(0xFF2F9E6A),
                            )
                          : null,
                ),
              ),
              if (_cityResults.isNotEmpty) ...[
                const SizedBox(height: 6),
                Material(
                  elevation: 1,
                  borderRadius: BorderRadius.circular(8),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 180),
                    child: ListView.separated(
                      shrinkWrap: true,
                      itemCount: _cityResults.length,
                      separatorBuilder: (_, __) => const Divider(height: 1),
                      itemBuilder: (context, index) {
                        final item = _cityResults[index];
                        final name = item['name']?.toString() ?? '';
                        final uf = item['uf']?.toString() ?? '';
                        return ListTile(
                          dense: true,
                          title: Text('$name, $uf'),
                          onTap: () => _selectCity(item),
                        );
                      },
                    ),
                  ),
                ),
              ],
              if (_selectedUf != null &&
                  _selectedCity != null &&
                  _cityResults.isEmpty) ...[
                const SizedBox(height: 8),
                Text(
                  'UF: $_selectedUf',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
              const SizedBox(height: 12),
              categoryField,
              const SizedBox(height: 12),
              TextField(
                controller: _address,
                textCapitalization: TextCapitalization.sentences,
                decoration: const InputDecoration(
                  labelText: 'Endereço (logradouro)',
                  border: OutlineInputBorder(),
                ),
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancelar'),
        ),
        FilledButton(
          onPressed: _submit,
          child: const Text('Salvar rascunho'),
        ),
      ],
    );
  }
}