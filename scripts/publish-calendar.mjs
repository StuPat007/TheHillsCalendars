import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const graphBaseUrl = 'https://graph.microsoft.com/v1.0';

export function escapeIcsText(value) {
  return String(value)
    .replaceAll('\\', '\\\\')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

function foldIcsLine(line) {
  const bytes = new TextEncoder();
  const chunks = [];
  let chunk = '';
  let chunkLength = 0;

  for (const character of line) {
    const characterLength = bytes.encode(character).length;
    if (chunkLength + characterLength > 75 && chunk) {
      chunks.push(chunk);
      chunk = ` ${character}`;
      chunkLength = 1 + characterLength;
    } else {
      chunk += character;
      chunkLength += characterLength;
    }
  }

  chunks.push(chunk);
  return chunks.join('\r\n');
}

function formatUtc(value) {
  return value.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function parseBoolean(value, fieldName) {
  if (value === true || value === 'true' || value === 'Yes') return true;
  if (value === false || value === 'false' || value === 'No') return false;
  throw new Error(`${fieldName} must be a boolean.`);
}

function dateOnly(value, fieldName) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!match) throw new Error(`${fieldName} must start with an ISO date.`);
  return match.slice(1).join('');
}

function nextDate(date) {
  const parsed = new Date(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + 1);
  return parsed.toISOString().slice(0, 10).replaceAll('-', '');
}

function toAudienceArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value.split(';#').filter(Boolean);
  return [];
}

export function normalizeEvent(item, { academicYear, className }) {
  const fields = item.fields ?? {};
  const status = fields.Status;
  const audiences = toAudienceArray(fields.Audience);
  const isEligible =
    fields.AcademicYear === academicYear &&
    audiences.some((audience) => audience === 'School-wide' || audience === className) &&
    (status === 'Approved' || status === 'Cancelled');

  if (!isEligible) return null;

  const errors = [];
  for (const fieldName of ['Title', 'ExternalEventId', 'EventStart', 'EventEnd']) {
    if (!fields[fieldName]) errors.push(`${fieldName} is required`);
  }
  if (errors.length) throw new Error(`List item ${item.id}: ${errors.join(', ')}.`);

  const allDay = parseBoolean(fields.AllDay, `List item ${item.id} AllDay`);
  const event = {
    allDay,
    description: fields.Description ?? '',
    id: String(fields.ExternalEventId),
    location: fields.Location ?? '',
    modified: item.lastModifiedDateTime ?? new Date(0).toISOString(),
    status,
    summary: fields.Title,
  };

  if (allDay) {
    event.start = dateOnly(fields.EventStart, `List item ${item.id} EventStart`);
    event.end = nextDate(dateOnly(fields.EventEnd, `List item ${item.id} EventEnd`));
    if (event.end <= event.start) throw new Error(`List item ${item.id}: EventEnd must not precede EventStart.`);
  } else {
    event.start = new Date(fields.EventStart);
    event.end = new Date(fields.EventEnd);
    if (Number.isNaN(event.start.valueOf()) || Number.isNaN(event.end.valueOf())) {
      throw new Error(`List item ${item.id}: EventStart and EventEnd must be valid date-times.`);
    }
    if (event.end <= event.start) throw new Error(`List item ${item.id}: EventEnd must follow EventStart.`);
  }

  return event;
}

function eventLines(event, generatedAt) {
  const sequence = Math.floor(new Date(event.modified).valueOf() / 1000);
  if (Number.isNaN(sequence)) throw new Error(`Event ${event.id}: invalid modification timestamp.`);

  const lines = [
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(`the-hills-${event.id}@parent-calendar`)}`,
    `DTSTAMP:${formatUtc(generatedAt)}`,
    `SEQUENCE:${sequence}`,
    `STATUS:${event.status === 'Cancelled' ? 'CANCELLED' : 'CONFIRMED'}`,
    `SUMMARY:${escapeIcsText(event.summary)}`,
  ];

  if (event.description) lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  if (event.location) lines.push(`LOCATION:${escapeIcsText(event.location)}`);
  if (event.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${event.start}`, `DTEND;VALUE=DATE:${event.end}`);
  } else {
    lines.push(`DTSTART:${formatUtc(event.start)}`, `DTEND:${formatUtc(event.end)}`);
  }
  lines.push('END:VEVENT');
  return lines;
}

export function buildCalendar(items, config, generatedAt = new Date()) {
  const events = items
    .map((item) => normalizeEvent(item, config))
    .filter(Boolean)
    .sort((left, right) => {
      const leftStart = left.allDay ? left.start : left.start.valueOf();
      const rightStart = right.allDay ? right.start : right.start.valueOf();
      return leftStart < rightStart ? -1 : leftStart > rightStart ? 1 : 0;
    });
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//The Hills Calendars//Parent Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events.flatMap((event) => eventLines(event, generatedAt)),
    'END:VCALENDAR',
  ];
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

async function fetchAccessToken(config) {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: 'client_credentials',
    scope: 'https://graph.microsoft.com/.default',
  });
  const response = await fetch(`https://login.microsoftonline.com/${config.tenantId}/oauth2/v2.0/token`, {
    body,
    method: 'POST',
  });
  if (!response.ok) throw new Error(`Microsoft identity token request failed: ${response.status} ${await response.text()}`);
  return (await response.json()).access_token;
}

async function fetchListItems(config, token) {
  let url = `${graphBaseUrl}/sites/${config.siteId}/lists/${config.listId}/items?expand=fields&$top=999`;
  const items = [];
  while (url) {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(`Microsoft Graph list request failed: ${response.status} ${await response.text()}`);
    const payload = await response.json();
    items.push(...payload.value);
    url = payload['@odata.nextLink'];
  }
  return items;
}

function requiredEnvironment(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set.`);
  return value;
}

export async function publishCalendar() {
  const config = {
    academicYear: requiredEnvironment('CALENDAR_ACADEMIC_YEAR'),
    className: requiredEnvironment('CALENDAR_CLASS'),
    clientId: requiredEnvironment('AZURE_CLIENT_ID'),
    clientSecret: requiredEnvironment('AZURE_CLIENT_SECRET'),
    listId: requiredEnvironment('SHAREPOINT_LIST_ID'),
    siteId: requiredEnvironment('SHAREPOINT_SITE_ID'),
    tenantId: requiredEnvironment('AZURE_TENANT_ID'),
  };
  const token = await fetchAccessToken(config);
  const items = await fetchListItems(config, token);
  const calendar = buildCalendar(items, config);
  const outputDirectory = path.resolve('docs');
  await mkdir(outputDirectory, { recursive: true });
  await writeFile(path.join(outputDirectory, 'el-capitan.ics'), calendar, 'utf8');
  console.log(`Published ${config.className} calendar from ${items.length} SharePoint list items.`);
}

const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMainModule) {
  publishCalendar().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
