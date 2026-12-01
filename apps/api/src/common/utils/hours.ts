import { BUSINESS_TIME_ZONE } from '../constants/timezone';

export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export type DayKey = (typeof DAY_KEYS)[number];

type DayHours = {
  open?: string;
  close?: string;
  closed?: boolean;
  periods?: { open?: string; close?: string }[];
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

function slotsForDay(day: DayHours | undefined): { open: string; close: string }[] {
  if (!day || day.closed === true) return [];
  const periods = day.periods;
  if (Array.isArray(periods) && periods.length > 0) {
    const slots: { open: string; close: string }[] = [];
    for (const period of periods) {
      const open = period.open?.trim() ?? '';
      const close = period.close?.trim() ?? '';
      if (!open || !close) continue;
      slots.push({ open, close });
    }
    return slots;
  }
  const open = day.open?.trim() ?? '';
  const close = day.close?.trim() ?? '';
  if (open && close) return [{ open, close }];
  return [];
}

function isWithinSlot(
  open: string,
  close: string,
  currentMinutes: number,
  sameDayOnly: boolean,
): boolean | null {
  const openMin = parseHm(open);
  const closeMin = parseHm(close);
  if (openMin === null || closeMin === null) return null;
  if (openMin === closeMin) return false;
  if (closeMin < openMin) {
    if (sameDayOnly) return currentMinutes >= openMin;
    return currentMinutes < closeMin;
  }
  if (sameDayOnly) {
    return currentMinutes >= openMin && currentMinutes < closeMin;
  }
  return false;
}

/**
 * hoursJson example:
 * {
 *   "mon": { "open": "10:00", "close": "22:00" },
 *   "tue": { "open": "10:00", "close": "22:00" },
 *   "wed": { "closed": false, "periods": [{ "open": "11:00", "close": "14:30" }, { "open": "18:00", "close": "23:00" }] },
 *   "sun": { "closed": true }
 * }
 */
export function computeIsOpen(
  hoursJson: unknown,
  now: Date = new Date(),
): boolean | null {
  if (!hoursJson || typeof hoursJson !== 'object') {
    return null;
  }

  const map = hoursJson as Record<string, DayHours>;
  const wall = businessWallClock(now);
  const current = wall.hour * 60 + wall.minute;

  const previousSlots = slotsForDay(map[previousDayKey(wall.weekday)]);
  for (const slot of previousSlots) {
    const overnight = isWithinSlot(slot.open, slot.close, current, false);
    if (overnight === true) return true;
  }

  const day = map[wall.weekday];
  if (!day) {
    return null;
  }
  if (day.closed === true) {
    return false;
  }

  const slots = slotsForDay(day);
  if (slots.length === 0) {
    return null;
  }

  let sawNull = false;
  for (const slot of slots) {
    const state = isWithinSlot(slot.open, slot.close, current, true);
    if (state === true) return true;
    if (state === null) sawNull = true;
  }
  return sawNull ? null : false;
}

export function parseWallClockHm(value: string): number | null {
  return parseHm(value);
}

function parseHm(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}