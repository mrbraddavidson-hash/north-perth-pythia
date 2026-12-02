import React from 'react';

// "Updated 9:41 a.m." (with the date when it isn't today), in Toronto time. `at` is when the data was last
// loaded or, where the source says, when it was issued. Renders nothing until there is a time.
export function formatUpdated(at: Date | string): string {
  const d = typeof at === 'string' ? new Date(at) : at;
  if (Number.isNaN(d.getTime())) return '';
  const tz = { timeZone: 'America/Toronto' } as const;
  const day = (x: Date) => x.toLocaleDateString('en-CA', tz);
  const time = d.toLocaleTimeString('en-CA', { ...tz, hour: 'numeric', minute: '2-digit' });
  return day(d) === day(new Date()) ? time : `${d.toLocaleDateString('en-CA', { ...tz, month: 'short', day: 'numeric' })}, ${time}`;
}

export const UpdatedStamp: React.FC<{ at: Date | string | null | undefined; label?: string; className?: string }> = ({
  at,
  label = 'Updated',
  className = '',
}) => {
  if (!at) return null;
  const text = formatUpdated(at);
  if (!text) return null;
  const iso = (typeof at === 'string' ? new Date(at) : at).toISOString();
  return (
    <p className={`text-[9px] text-slate-500 font-mono ${className}`}>
      {label} <time dateTime={iso}>{text}</time>
    </p>
  );
};
