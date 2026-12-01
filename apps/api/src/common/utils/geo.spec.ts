import { geocodeVenueProfileQueries } from './geo';

describe('geocodeVenueProfileQueries', () => {
  const city = 'São José do Rio Preto';
  const state = 'SP';

  it('expands Brazilian address abbreviations', () => {
    const queries = geocodeVenueProfileQueries({
      address: 'Av. México, 525, Jd. América',
      city,
      state,
    });
    expect(queries[0]).toContain('Avenida México');
    expect(queries[0]).toContain('Jardim América');
  });

  it('adds street-only fallbacks without neighbourhood', () => {
    const queries = geocodeVenueProfileQueries({
      address: 'R. Abrão Thomé, 602 - Jardim Walkiria',
      city,
      state,
    });
    expect(queries.some((q) => q.startsWith('Rua Abrão Thomé, 602,'))).toBe(
      true,
    );
    expect(
      queries.some(
        (q) =>
          q.includes('São José do Rio Preto') &&
          !q.includes('Walkiria') &&
          q.includes('Abrão Thomé'),
      ),
    ).toBe(true);
  });

  it('fixes common street name typos', () => {
    const queries = geocodeVenueProfileQueries({
      address: 'Av Juscelino Kubistichek de Oliveira, 5000',
      city,
      state,
    });
    expect(queries[0]).toContain('Kubitschek');
  });
});