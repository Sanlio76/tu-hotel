export type ICalEvent = {
  uid: string;
  summary: string;
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD (exclusivo)
};

function toICalDate(iso: string): string {
  return iso.replace(/-/g, "");
}

function escape(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n?/g, "\n")
    .replace(/\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function dtStamp(): string {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function toICS(events: ICalEvent[]): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//La Giraldilla//Reservas//ES",
    "CALSCALE:GREGORIAN",
  ];

  for (const event of events) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${escape(event.uid)}`);
    lines.push(`DTSTAMP:${dtStamp()}`);
    lines.push(`DTSTART;VALUE=DATE:${toICalDate(event.start)}`);
    lines.push(`DTEND;VALUE=DATE:${toICalDate(event.end)}`);
    lines.push(`SUMMARY:${escape(event.summary)}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
