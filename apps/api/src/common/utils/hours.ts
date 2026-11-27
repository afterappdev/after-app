import { BUSINESS_TIME_ZONE } from '../constants/timezone';

export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export type DayKey = (typeof DAY_KEYS)[number];

type HoursPeriod = { open?: string; close?: string };

export type DayHours = {
  open?: string;
  close?: string;
  closed?: boolean;
  periods?: HoursPeriod[];
};

const WEEKDAY_SHORT: Record<string, DayKey> = {
  sun: 'sun',
  mon: 'mon',
  tue: 'tue',
  wed: 'wed',
  thu: 'thu',
  fri: 'fri',
  sat: 'sat',
};

export type BusinessWallClock = {
  weekday: DayKey;
  hour: number;
  minute: number;
};

/**
 * Wall clock in the After business timezone. Independent of process TZ.
 */
export function businessWallClock(
  now: Date,
  timeZone = BUSINESS_TIME_ZONE,
): BusinessWallClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const weekdayRaw = (
    parts.find((part) => part.type === 'weekday')?.value ?? ''
  )
    .slice(0, 3)
    .toLowerCase();
  const weekday = WEEKDAY_SHORT[weekdayRaw];
  let hour = Number(parts.find((part) => part.type === 'hour')?.value);
  const minute = Number(parts.find((part) => part.type === 'minute')?.value);

  if (!weekday || !Number.isInteger(hour) || !Number.isInteger(minute)) {
    throw new Error('Não foi possível resolver o relógio no fuso de negócio.');
  }
  if (hour === 24) hour = 0;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error('Não foi possível resolver o relógio no fuso de negócio.');
  }
  return { weekday, hour, minute };
}

export function previousDayKey(key: DayKey): DayKey {
  const index = DAY_KEYS.indexOf(key);
  return DAY_KEYS[(index + 6) % 7];
}

type Interval = { open: number; close: number };

function parseHm(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function parseWallClockHm(value: string): number | null {
  return parseHm(value);
}

function intervalsForDay(day: DayHours): Interval[] | null | 'closed' {
  if (day.closed === true) {
    return 'closed';
  }

  const periods = day.periods;
  if (Array.isArray(periods) && periods.length > 0) {
    const out: Interval[] = [];
    for (const period of periods) {
      const open = parseHm(period.open ?? '');
      const close = parseHm(period.close ?? '');
      if (open === null || close === null) continue;
      if (open === close) continue;
      out.push({ open, close });
    }
    return out.length > 0 ? out : null;
  }

  if (!day.open || !day.close) {
    return null;
  }

  const open = parseHm(day.open);
  const close = parseHm(day.close);
  if (open === null || close === null) {
    return null;
  }
  if (open === close) {
    return 'closed';
  }
  return [{ open, close }];
}

function isOpenInInterval(current: number, open: number, close: number): boolean {
  if (close < open) {
    return current >= open || current < close;
  }
  return current >= open && current < close;
}

function isOpenInIntervals(
  intervals: Interval[],
  currentMinutes: number,
): boolean {
  return intervals.some((slot) =>
    isOpenInInterval(currentMinutes, slot.open, slot.close),
  );
}

function isOpenFromPreviousOvernight(
  previous: DayHours | undefined,
  currentMinutes: number,
): boolean {
  if (!previous) {
    return false;
  }
  const parsed = intervalsForDay(previous);
  if (parsed === 'closed' || parsed === null) {
    return false;
  }
  return parsed.some(
    (slot) => slot.close < slot.open && currentMinutes < slot.close,
  );
}

function isOpenOnCalendarDay(
  day: DayHours,
  currentMinutes: number,
): boolean | null {
  const parsed = intervalsForDay(day);
  if (parsed === 'closed') {
    return false;
  }
  if (parsed === null) {
    return null;
  }
  return isOpenInIntervals(parsed, currentMinutes);
}

/**
 * hoursJson example (legado):
 * { "mon": { "open": "10:00", "close": "22:00" }, "sun": { "closed": true } }
 *
 * Perfis padrão (split):
 * { "mon": { "closed": false, "periods": [{ "open": "11:30", "close": "15:00" }] } }
 */
export function computeIsOpen(
  hoursJson: unknown,
  now: Date = new Date(),
): boolean | null {
  if (!hoursJson || typeof hoursJson !== 'object' || Array.isArray(hoursJson)) {
    return null;
  }

  const map = hoursJson as Record<string, DayHours>;
  const wall = businessWallClock(now);
  const current = wall.hour * 60 + wall.minute;

  if (isOpenFromPreviousOvernight(map[previousDayKey(wall.weekday)], current)) {
    return true;
  }

  const day = map[wall.weekday];
  if (!day || typeof day !== 'object') {
    return null;
  }
  return isOpenOnCalendarDay(day, current);
}