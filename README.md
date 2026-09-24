# The Hills Calendars

An unofficial parent-maintained calendar that makes school dates easier for families to subscribe to. It is not connected to a school system, and school communications remain authoritative.

The first published feed combines 2026-27 El Capitan and school-wide events. Its public GitHub Pages URL works without a Microsoft 365 account.

## Local commands

Run all generator tests:

```powershell
npm test
```

Run one test by name:

```powershell
node --test --test-name-pattern="cancellations" test\publish-calendar.test.mjs
```

Generate the feed locally after configuring the environment:

```powershell
Copy-Item .env.example .env
# Set the values in .env, then load them into the current PowerShell session.
Get-Content .env | ForEach-Object { if ($_ -match '^([^=]+)=(.*)$') { Set-Item -Path "Env:$($matches[1])" -Value $matches[2] } }
npm run publish:calendar
```

See [Calendar setup](CALENDAR_SETUP.md) for the List schema, Microsoft Graph permissions, and GitHub configuration.
