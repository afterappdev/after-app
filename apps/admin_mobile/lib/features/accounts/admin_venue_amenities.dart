import 'package:flutter/material.dart';

class AdminVenueAmenity {
  const AdminVenueAmenity({
    required this.key,
    required this.label,
    required this.icon,
  });

  final String key;
  final String label;
  final IconData icon;
}

/// Mesmo conjunto do app consumidor (`VenueAmenities.all`).
const adminVenueAmenities = <AdminVenueAmenity>[
  AdminVenueAmenity(
    key: 'acceptsMealVoucher',
    label: 'Vale-refeição',
    icon: Icons.confirmation_number_outlined,
  ),
  AdminVenueAmenity(
    key: 'isPetFriendly',
    label: 'Pet friendly',
    icon: Icons.pets_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasKidsSpace',
    label: 'Espaço kids',
    icon: Icons.child_care_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasWheelchairAccess',
    label: 'Acessibilidade',
    icon: Icons.accessible,
  ),
  AdminVenueAmenity(
    key: 'hasLiveMusic',
    label: 'Música ao vivo',
    icon: Icons.music_note_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasBirthdayTreat',
    label: 'Benefício para aniversariantes',
    icon: Icons.cake_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasDelivery',
    label: 'Delivery',
    icon: Icons.delivery_dining_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasGlutenFreeFood',
    label: 'Opções sem glúten',
    icon: Icons.bakery_dining_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasLactoseFreeFood',
    label: 'Opções sem lactose',
    icon: Icons.local_drink_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasAirConditioning',
    label: 'Ambiente climatizado',
    icon: Icons.ac_unit_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasBabyChangingRoom',
    label: 'Fraldário',
    icon: Icons.baby_changing_station,
  ),
  AdminVenueAmenity(
    key: 'hasOwnParking',
    label: 'Estacionamento próprio',
    icon: Icons.local_parking_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasWifi',
    label: 'Wi-Fi',
    icon: Icons.wifi,
  ),
  AdminVenueAmenity(
    key: 'acceptsReservations',
    label: 'Aceita reservas',
    icon: Icons.event_available_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasOutdoorArea',
    label: 'Área externa',
    icon: Icons.deck_outlined,
  ),
  AdminVenueAmenity(
    key: 'showsSportsBroadcasts',
    label: 'Transmissão de jogos',
    icon: Icons.sports_soccer_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasVegetarianOptions',
    label: 'Opções vegetarianas',
    icon: Icons.eco_outlined,
  ),
  AdminVenueAmenity(
    key: 'hasVeganOptions',
    label: 'Opções veganas',
    icon: Icons.spa_outlined,
  ),
];