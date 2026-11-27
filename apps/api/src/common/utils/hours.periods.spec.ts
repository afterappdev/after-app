import { computeIsOpen } from './hours';

function utc(iso: string): Date {
  return new Date(iso);
}

const MIRAI_FRIDAY_PERIODS = {
  fri: {
    closed: false,
    periods: [
      { open: '11:30', close: '14:30' },
      { open: '18:00', close: '23:30' },
    ],
  },
  sat: { open: '18:30', close: '23:30' },
};

const COCO_SPLIT_MON = {
  mon: {
    closed: false,
    periods: [
      { open: '11:30', close: '15:00' },
      { open: '17:00', close: '22:00' },
    ],
  },
  fri: { open: '11:30', close: '23:00' },
  _hoursMeta: { mode: 'split' },
};

describe('computeIsOpen períodos (perfis padrão)', () => {
  it('sexta 12:00 SP dentro do primeiro período → aberto', () => {
    expect(
      computeIsOpen(MIRAI_FRIDAY_PERIODS, utc('2026-09-18T15:00:00.000Z')),
    ).toBe(true);
  });

  it('sexta 16:00 SP entre períodos → fechado', () => {
    expect(
      computeIsOpen(MIRAI_FRIDAY_PERIODS, utc('2026-09-18T19:00:00.000Z')),
    ).toBe(false);
  });

  it('sexta 20:00 SP no segundo período → aberto', () => {
    expect(
      computeIsOpen(MIRAI_FRIDAY_PERIODS, utc('2026-09-18T23:00:00.000Z')),
    ).toBe(true);
  });

  it('segunda com periods no dia atual → aberto no almoço', () => {
    expect(
      computeIsOpen(COCO_SPLIT_MON, utc('2026-09-14T15:00:00.000Z')),
    ).toBe(true);
  });

  it('ignora _hoursMeta e não trata como dia', () => {
    expect(computeIsOpen(COCO_SPLIT_MON, utc('2026-09-18T15:00:00.000Z'))).toBe(
      true,
    );
  });

  it('dia ausente no JSON → null', () => {
    expect(
      computeIsOpen({ mon: { open: '10:00', close: '18:00' } }, utc('2026-09-18T15:00:00.000Z')),
    ).toBeNull();
  });

  it('único período overnight 18:00–02:00', () => {
    const hours = {
      mon: { closed: false, periods: [{ open: '18:00', close: '02:00' }] },
    };
    expect(computeIsOpen(hours, utc('2026-09-15T04:59:00.000Z'))).toBe(true);
    expect(computeIsOpen(hours, utc('2026-09-15T05:00:00.000Z'))).toBeNull();
  });
});