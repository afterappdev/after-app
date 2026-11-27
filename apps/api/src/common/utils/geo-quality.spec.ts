import { assessNominatimResults } from './geo-quality';

describe('assessNominatimResults', () => {
  it('rejeita centróide municipal sem rua', () => {
    const assessed = assessNominatimResults(
      [
        {
          lat: '-20.8197',
          lon: '-49.3794',
          class: 'boundary',
          type: 'administrative',
          importance: 0.55,
          address: { state: 'São Paulo', city: 'São José do Rio Preto' },
        },
      ],
      {
        city: 'São José do Rio Preto',
        state: 'SP',
        address: 'Rua Cila, 3251',
      },
    );
    expect(assessed.status).toBe('generic');
    expect(assessed.point).toBeNull();
  });

  it('aprova resultado com rua e número', () => {
    const assessed = assessNominatimResults(
      [
        {
          lat: '-20.8123',
          lon: '-49.3811',
          class: 'building',
          type: 'house',
          address: {
            road: 'Rua Cila',
            house_number: '3251',
            city: 'São José do Rio Preto',
            state: 'São Paulo',
          },
        },
      ],
      {
        city: 'São José do Rio Preto',
        state: 'SP',
        address: 'Rua Cila, 3251',
      },
    );
    expect(assessed.status).toBe('approved');
    expect(assessed.point).toEqual({ lat: -20.8123, lng: -49.3811 });
    expect(assessed.precision).toBe('house');
  });
});