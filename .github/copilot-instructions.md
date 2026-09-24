# Copilot Instructions

## Commands

Run the full test suite:

```powershell
npm test
```

Run a single test:

```powershell
node --test --test-name-pattern="cancellations" test\publish-calendar.test.mjs
```

Generate the public feed after loading the Microsoft Graph environment variables from `.env`:

```powershell
npm run publish:calendar
```

## Architecture

- `Key Dates for 26 27 p&C edition.docx` is a reference source for date transcription, not the publishing source.
- A private SharePoint List holds reviewed events. `scripts/publish-calendar.mjs` reads it with Microsoft Graph, validates eligible El Capitan and school-wide events, and writes `docs\el-capitan.ics`.
- `.github\workflows\publish-calendar.yml` runs the generator and deploys the `docs\` artifact to public GitHub Pages. Parents need no Microsoft account to subscribe.

## Calendar conventions

- The calendar is an unofficial parent-maintained convenience service; school communications are authoritative. Never use or require school credentials, tenants, or systems.
- SharePoint field names are an API contract. Keep the exact internal names documented in `CALENDAR_SETUP.md`.
- Publish only `Approved` and `Cancelled` entries for `CALENDAR_ACADEMIC_YEAR` whose `Audience` includes `School-wide` or `CALENDAR_CLASS`. Keep incomplete or `TBC` entries as `Draft`.
- `ExternalEventId` is immutable: it produces the stable iCalendar UID that prevents duplicate events for subscribers. Cancel events through `Status: Cancelled`; do not delete them.
- `EventEnd` is inclusive for all-day events. For timed events, it must be later than `EventStart`; store an unambiguous ISO date-time.
- Never publish private source or review fields, and do not commit Microsoft Graph secrets. Store credentials only in GitHub Actions secrets or a local ignored `.env`.
