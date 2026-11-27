import { listStandardHoursWeekGaps } from './venue-standard-profile';

describe('listStandardHoursWeekGaps', () => {
  it('marca dias ausentes sem inventar horários', () => {
    const gaps = listStandardHoursWeekGaps({
      mon: { open: '18:00', close: '02:00' },
    });
    expect(gaps).toContain('domingo: horário não informado');
    expect(gaps).toContain('terça-feira: horário não informado');
    expect(gaps).not.toContain('segunda-feira: horário não informado');
  });

  it('dia fechado explícito não gera gap', () => {
    const gaps = listStandardHoursWeekGaps({
      mon: { closed: true },
      tue: { closed: true },
      wed: { closed: true },
      thu: { closed: true },
      fri: { closed: true },
      sat: { closed: true },
      sun: { closed: true },
    });
    expect(gaps).toHaveLength(0);
  });
});