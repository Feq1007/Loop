const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function datePartsInTimeZone(date: Date, timeZone: string): Record<string, string> {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

export function dateKeyInTimeZone(value: Date | string | number, timeZone: string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new RangeError('INVALID_DATE');
  const parts = datePartsInTimeZone(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function addDaysToDateKey(dateKey: string, dayOffset: number): string {
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match) throw new RangeError(`INVALID_DATE_KEY: ${dateKey}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const next = new Date(Date.UTC(year, month - 1, day + dayOffset));
  return `${next.getUTCFullYear().toString().padStart(4, '0')}-${(next.getUTCMonth() + 1)
    .toString()
    .padStart(2, '0')}-${next.getUTCDate().toString().padStart(2, '0')}`;
}

export function zonedDateTimeToUtcIso(
  dateKey: string,
  hour: number,
  minute: number,
  timeZone: string
): string {
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match) throw new RangeError(`INVALID_DATE_KEY: ${dateKey}`);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new RangeError('INVALID_HOUR');
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) throw new RangeError('INVALID_MINUTE');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const desiredUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let utc = desiredUtc;
  for (let pass = 0; pass < 2; pass += 1) {
    const parts = datePartsInTimeZone(new Date(utc), timeZone);
    const localAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      0,
      0
    );
    const offset = localAsUtc - utc;
    utc = desiredUtc - offset;
  }
  return new Date(utc).toISOString();
}
