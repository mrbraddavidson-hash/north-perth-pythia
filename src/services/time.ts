// "Dec 2, 9:41 a.m." in Toronto time (the year is added when it isn't this year). Empty string for a bad date.
export function formatUpdated(at: Date | string | number): string {
  const d = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const tz = 'America/Toronto';
  const year = (x: Date) => x.toLocaleDateString('en-CA', { timeZone: tz, year: 'numeric' });
  const date = d.toLocaleDateString('en-CA', {
    timeZone: tz,
    month: 'short',
    day: 'numeric',
    ...(year(d) === year(new Date()) ? {} : { year: 'numeric' }),
  });
  const time = d.toLocaleTimeString('en-CA', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  return `${date}, ${time}`;
}
