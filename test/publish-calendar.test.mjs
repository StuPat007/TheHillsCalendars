import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCalendar, escapeIcsText } from '../scripts/publish-calendar.mjs';

const config = { academicYear: '2026-27', className: 'El Capitan' };

function item(id, fields, lastModifiedDateTime = '2026-09-01T10:00:00Z') {
  return { id, fields, lastModifiedDateTime };
}

test('generates El Capitan and school-wide events but excludes other classes and drafts', () => {
  const calendar = buildCalendar([
    item('1', {
      AcademicYear: '2026-27', AllDay: true, Audience: ['El Capitan'], EventEnd: '2026-09-14',
      EventStart: '2026-09-14', ExternalEventId: 'elcap-001', Status: 'Approved', Title: 'Year 6 production',
    }),
    item('2', {
      AcademicYear: '2026-27', AllDay: false, Audience: ['School-wide'], EventEnd: '2026-09-15T10:00:00Z',
      EventStart: '2026-09-15T09:00:00Z', ExternalEventId: 'school-001', Status: 'Approved', Title: 'School event',
    }),
    item('3', {
      AcademicYear: '2026-27', AllDay: true, Audience: ['Kilimanjaro'], EventEnd: '2026-09-16',
      EventStart: '2026-09-16', ExternalEventId: 'other-001', Status: 'Approved', Title: 'Other class',
    }),
    item('4', {
      AcademicYear: '2026-27', AllDay: true, Audience: ['El Capitan'], EventEnd: '2026-09-17',
      EventStart: '2026-09-17', ExternalEventId: 'draft-001', Status: 'Draft', Title: 'Draft event',
    }),
  ], config, new Date('2026-09-01T12:00:00Z'));

  assert.match(calendar, /SUMMARY:Year 6 production/);
  assert.match(calendar, /DTSTART;VALUE=DATE:20260914\r\nDTEND;VALUE=DATE:20260915/);
  assert.match(calendar, /SUMMARY:School event/);
  assert.doesNotMatch(calendar, /Other class|Draft event/);
});

test('emits cancellations with a stable UID and rejects incomplete approved events', () => {
  const cancelled = buildCalendar([item('1', {
    AcademicYear: '2026-27', AllDay: true, Audience: ['El Capitan'], EventEnd: '2026-10-01',
    EventStart: '2026-10-01', ExternalEventId: 'elcap-001', Status: 'Cancelled', Title: 'Cancelled trip',
  })], config);
  assert.match(cancelled, /UID:the-hills-elcap-001@parent-calendar/);
  assert.match(cancelled, /STATUS:CANCELLED/);

  assert.throws(() => buildCalendar([item('2', {
    AcademicYear: '2026-27', AllDay: true, Audience: ['El Capitan'], EventStart: '2026-10-01',
    ExternalEventId: 'elcap-002', Status: 'Approved', Title: 'Incomplete trip',
  })], config), /EventEnd is required/);
});

test('escapes special iCalendar text characters', () => {
  assert.equal(escapeIcsText('One, two; three\\four\nfive'), 'One\\, two\\; three\\\\four\\nfive');
});

test('orders all-day and timed events by their start', () => {
  const calendar = buildCalendar([
    item('timed', {
      AcademicYear: '2026-27', AllDay: false, Audience: ['El Capitan'], EventEnd: '2026-10-02T10:00:00Z',
      EventStart: '2026-10-02T09:00:00Z', ExternalEventId: 'timed', Status: 'Approved', Title: 'Timed event',
    }),
    item('all-day', {
      AcademicYear: '2026-27', AllDay: true, Audience: ['El Capitan'], EventEnd: '2026-10-01',
      EventStart: '2026-10-01', ExternalEventId: 'all-day', Status: 'Approved', Title: 'All-day event',
    }),
  ], config);
  assert.ok(calendar.indexOf('SUMMARY:All-day event') < calendar.indexOf('SUMMARY:Timed event'));
});
