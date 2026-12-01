import 'package:after_app/core/constants/publication_image.dart';
import 'package:after_app/features/home/home_feed_cards.dart';
import 'package:after_app/features/home/home_visual.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('home feed reconhece cidade de cadastro vs navegação', () {
    expect(
      homeFeedMatchesProfileCity(
        displayedCity: 'São Paulo',
        displayedUf: 'SP',
        profileCity: 'São Paulo',
        profileUf: 'SP',
      ),
      isTrue,
    );
    expect(
      homeFeedMatchesProfileCity(
        displayedCity: 'Campinas',
        displayedUf: 'SP',
        profileCity: 'São Paulo',
        profileUf: 'SP',
      ),
      isFalse,
    );
  });

  test('arte de promoção segue 9:16 sem crop', () {
    expect(
      HomeVisual.promoImageWidth / HomeVisual.promoImageHeight,
      closeTo(PublicationImage.aspectRatio, 0.0001),
    );
    expect(HomeVisual.promoImageFit, BoxFit.contain);
  });

  test('coluna da home aproveita a largura sem esticar os cards', () {
    expect(HomeVisual.columnMaxWidth(360), 480);
    expect(HomeVisual.columnMaxWidth(800), 540);
    expect(HomeVisual.columnMaxWidth(1440), 600);
  });

  test('legenda de localização segue a origem da cidade', () {
    expect(
      homeLocationCaption(
        displayedCity: 'Campinas',
        displayedUf: 'SP',
        profileCity: 'Campinas',
        profileUf: 'SP',
      ),
      'Sua cidade',
    );
    expect(
      homeLocationCaption(
        displayedCity: 'São Paulo',
        displayedUf: 'SP',
        profileCity: 'Campinas',
        profileUf: 'SP',
      ),
      'Cidade selecionada',
    );
    expect(
      homeLocationCaption(
        displayedCity: 'Sua cidade',
        displayedUf: '',
        profileCity: '',
        profileUf: '',
      ),
      isNull,
    );
  });

  test('selo de oferta só aparece com sinal comercial explícito', () {
    expect(
      homePromotionShowsOfferMark(
        title: 'Chopp em dobro',
        detail: 'Até as 20h',
      ),
      isTrue,
    );
    expect(
      homePromotionShowsOfferMark(title: '20% no chopp', detail: ''),
      isTrue,
    );
    expect(
      homePromotionShowsOfferMark(title: 'Show ao vivo', detail: 'Banda local'),
      isFalse,
    );
    expect(
      homePromotionShowsOfferMark(
        title: 'Promoção do dia',
        detail: 'Evento especial',
      ),
      isFalse,
    );
    expect(homePromotionShowsOfferMark(title: '', detail: ''), isFalse);
  });

  testWidgets('cards isolados aplicam as cores de cada seção', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ListView(
            children: [
              HomePromoCard(
                imageUrl: '',
                venueName: 'Refúgio',
                avgRating: 4.5,
                reviewCount: 12,
                isOpen: false,
                hasOpenInfo: true,
                category: 'Restaurantes',
                dealTitle: 'Chopp em dobro',
                dealDetail: 'Até as 20h',
                validUntil: '14/10/2026',
                distanceLabel: '~9,2 km',
                onTap: () {},
              ),
              HomeVenueCard(
                imageUrl: '',
                venueName: 'Flash',
                isOpen: true,
                hasOpenInfo: true,
                category: 'Baladas e Boates',
                city: 'São José do Rio Preto',
                description: 'Música boa',
                distanceLabel: '~1,5 km',
                onTap: () {},
              ),
            ],
          ),
        ),
      ),
    );

    final promoSurface = tester.widget<Material>(
      find
          .descendant(
            of: find.byType(HomePromoCard),
            matching: find.byType(Material),
          )
          .first,
    );
    final venueSurface = tester.widget<Material>(
      find
          .descendant(
            of: find.byType(HomeVenueCard),
            matching: find.byType(Material),
          )
          .first,
    );
    expect(promoSurface.color, HomeVisual.orangeCard);
    expect(venueSurface.color, HomeVisual.purpleCard);
    expect(
      promoSurface.borderRadius,
      BorderRadius.circular(HomeVisual.cardRadius),
    );
    final promoImage = tester.widget<SizedBox>(
      find
          .descendant(
            of: find.byType(HomePromoCard),
            matching: find.byWidgetPredicate(
              (widget) =>
                  widget is SizedBox &&
                  widget.width == HomeVisual.promoImageWidth,
            ),
          )
          .first,
    );
    expect(promoImage.width, HomeVisual.promoImageWidth);
    expect(promoImage.height, HomeVisual.promoImageHeight);
    expect(
      HomeVisual.promoImageHeight,
      greaterThan(HomeVisual.imageHeight),
    );
    final name = tester.widget<Text>(find.text('Refúgio'));
    expect(name.style?.fontSize, 17);
    expect(name.maxLines, 1);
    expect(find.byType(HomeOfferMark), findsOneWidget);
    expect(find.text('Válido para o dia 14/10/2026'), findsOneWidget);
    expect(find.text('4,5 (12)'), findsNothing);
    expect(find.text('São José do Rio Preto'), findsOneWidget);
  });

  testWidgets('arte de promoção no card usa contain em frame 9:16', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: HomePromoCard(
            imageUrl: 'https://example.com/story.png',
            venueName: 'Bar',
            isOpen: true,
            hasOpenInfo: true,
            category: 'Bares',
            dealTitle: 'Evento',
            dealDetail: 'Hoje',
            validUntil: '01/12/2026',
            onTap: () {},
          ),
        ),
      ),
    );

    final promoImage = tester.widget<Image>(
      find.descendant(
        of: find.byType(HomePromoCard),
        matching: find.byType(Image),
      ),
    );
    expect(promoImage.fit, HomeVisual.promoImageFit);
    expect(promoImage.width, HomeVisual.promoImageWidth);
    expect(promoImage.height, HomeVisual.promoImageHeight);
  });

  testWidgets('logo do local no card usa contain no quadrado fixo', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: HomeVenueCard(
            imageUrl: 'https://example.com/logo.png',
            venueName: 'Bar',
            isOpen: true,
            hasOpenInfo: true,
            category: 'Bares',
            city: 'SP',
            description: 'Teste',
            onTap: () {},
          ),
        ),
      ),
    );

    final images = tester.widgetList<Image>(find.byType(Image));
    final venueLogo = images.firstWhere(
      (image) => image.width == HomeVisual.imageWidth,
    );
    expect(venueLogo.fit, HomeVisual.venueLogoImageFit);
    expect(venueLogo.width, HomeVisual.imageWidth);
    expect(venueLogo.height, HomeVisual.imageHeight);
  });

  testWidgets('card de local tem altura rente à logo; promo usa altura do miolo', (
      tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Column(
            children: [
              HomeVenueCard(
                imageUrl: '',
                venueName: 'Vital Store',
                isOpen: true,
                hasOpenInfo: true,
                category: 'Cafeterias',
                city: 'São José do Rio Preto, SP',
                description: 'Linha curta',
                onTap: () {},
              ),
              HomeVenueCard(
                imageUrl: '',
                venueName: 'Picanha Na Chapa',
                isOpen: false,
                hasOpenInfo: true,
                category: 'Churrascarias',
                city: 'São José do Rio Preto, SP',
                description:
                    'Restaurante Alacarte de Carnes Premium com duas linhas',
                onTap: () {},
              ),
              HomePromoCard(
                imageUrl: '',
                venueName: 'Bar',
                isOpen: true,
                hasOpenInfo: true,
                category: 'Bares',
                dealTitle: 'Chopp em dobro',
                dealDetail: 'Até as 20h',
                validUntil: '14/10/2026',
                onTap: () {},
              ),
            ],
          ),
        ),
      ),
    );

    final venueHeights = <double>[];
    for (final element in find.byType(HomeVenueCard).evaluate()) {
      final box = element.renderObject! as RenderBox;
      venueHeights.add(box.size.height);
    }
    final promoBox =
        tester.renderObject(find.byType(HomePromoCard)) as RenderBox;
    expect(venueHeights, [
      HomeVisual.venueCardBodyHeight,
      HomeVisual.venueCardBodyHeight,
    ]);
    expect(promoBox.size.height, HomeVisual.feedCardBodyHeight);
    expect(
      HomeVisual.venueCardBodyHeight,
      lessThan(HomeVisual.feedCardBodyHeight),
    );
  });

  testWidgets('local sem avaliações mantém linha de estrelas', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: HomeVenueCard(
            imageUrl: '',
            venueName: 'Novo Bar',
            isOpen: true,
            hasOpenInfo: true,
            category: 'Bares',
            city: 'São Paulo',
            description: 'Descrição',
            onTap: () {},
          ),
        ),
      ),
    );

    expect(find.text('Sem avaliações'), findsOneWidget);
    expect(find.byIcon(Icons.star_outline_rounded), findsNWidgets(5));
  });

  testWidgets('chip selecionado fica laranja e o restante branco', (
    tester,
  ) async {
    final today = DateTime(2026, 10, 14);
    final next = DateTime(2026, 10, 15);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: HomeDayStrip(
            days: [today, next],
            selected: today,
            labelFor: (day) => day == today ? 'Hoje' : 'Qui 15/10',
            onSelect: (_) {},
            onCalendar: () {},
          ),
        ),
      ),
    );

    final hoje = tester.widget<HomeDayChip>(
      find.widgetWithText(HomeDayChip, 'Hoje'),
    );
    final outro = tester.widget<HomeDayChip>(
      find.widgetWithText(HomeDayChip, 'Qui 15/10'),
    );
    expect(hoje.selected, isTrue);
    expect(outro.selected, isFalse);

    final hojeMaterial = tester.widget<Material>(
      find
          .descendant(
            of: find.widgetWithText(HomeDayChip, 'Hoje'),
            matching: find.byType(Material),
          )
          .first,
    );
    final outroMaterial = tester.widget<Material>(
      find
          .descendant(
            of: find.widgetWithText(HomeDayChip, 'Qui 15/10'),
            matching: find.byType(Material),
          )
          .first,
    );
    expect(hojeMaterial.color, HomeVisual.orange);
    expect(outroMaterial.color, Colors.white);
    expect(find.byIcon(Icons.calendar_today_outlined), findsOneWidget);
  });

  testWidgets('card estreito não estoura com texto longo', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: SizedBox(
            width: 320,
            child: HomePromoCard(
              imageUrl: '',
              venueName: 'Refúgio do Chef e da Casa de Shows',
              isOpen: false,
              hasOpenInfo: true,
              category: 'Restaurantes',
              dealTitle: 'Chopp em dobro até o fim da noite',
              dealDetail:
                  'Texto longo o bastante para ocupar duas linhas no card.',
              validUntil: '14/10/2026',
              distanceLabel: '~9,2 km',
              onTap: _noop,
            ),
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
  });
}

void _noop() {}
