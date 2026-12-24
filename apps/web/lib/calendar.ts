/**
 * Calendar export for date plans: a Google Calendar "add event" link (opens
 * the event pre-filled in the partner's own calendar) and a downloadable .ics
 * file for Apple Calendar / Outlook / Android Calendar.
 */

export interface CalendarEventInput {
  id: string;
  title: string;
  when: string; // ISO datetime
  where?: string;
  notes?: string;
  budget?: string;
  kindLabel?: string;
  durationMinutes?: number;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** RFC 5545 UTC timestamp: YYYYMMDDTHHMMSSZ */
export function icsTimestamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcs(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function eventDetails(event: CalendarEventInput): { start: Date; end: Date; details: string; location: string } {
  const start = new Date(event.when);
  const duration = event.durationMinutes ?? 120;
  const end = new Date(start.getTime() + duration * 60_000);
  const details = [
    event.kindLabel ?? 'Planned together on Luminova Love 💞',
    event.notes ? `Notes: ${event.notes}` : '',
    event.budget ? `Budget: ${event.budget}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return { start, end, details, location: event.where ?? '' };
}

export function googleCalendarUrl(event: CalendarEventInput): string {
  const { start, end, details, location } = eventDetails(event);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${icsTimestamp(start)}/${icsTimestamp(end)}`,
    details,
  });
  if (location) params.set('location', location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildIcs(event: CalendarEventInput): string {
  const { start, end, details, location } = eventDetails(event);
  const uid = `${event.id.replace(/[^a-zA-Z0-9-]/g, '') || 'date'}-${start.getTime()}@luminova.love`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Luminova Love//Date Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${icsTimestamp(new Date())}`,
    `DTSTART:${icsTimestamp(start)}`,
    `DTEND:${icsTimestamp(end)}`,
    `SUMMARY:${escapeIcs(event.title)}`,
    `DESCRIPTION:${escapeIcs(details)}`,
    ...(location ? [`LOCATION:${escapeIcs(location)}`] : []),
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcs(`Reminder: ${event.title}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

export function downloadIcs(event: CalendarEventInput): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const blob = new Blob([buildIcs(event)], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(event.title || 'our-date').replace(/[^\w\d -]+/g, '').trim().slice(0, 48) || 'our-date'}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}
