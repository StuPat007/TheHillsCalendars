# Central setup guide

This guide configures the personal systems that publish the 2026-27 El Capitan parent calendar. It is written for the project owner, who administers their own Microsoft 365 / Entra tenant.

> [!IMPORTANT]
> This is an unofficial, parent-maintained convenience calendar. Do not use school credentials, a school Microsoft 365 tenant, or school systems. Use information already shared with your family, and treat direct school communications as authoritative.

## 1. Confirm prerequisites

You need:

- An M365 tenant you administer that includes **SharePoint Online** and Microsoft Entra administration. Microsoft 365 Personal and Family subscriptions may not include SharePoint Online.
- A GitHub account and a GitHub repository for this directory.
- Permission to make a GitHub Pages site public. People subscribing to the calendar do not need GitHub or M365 accounts.
- Node.js 22 or later for an optional local publication check.

If SharePoint Online is not available in your own tenant, stop here. Do **not** use a school tenant. See [No-SharePoint alternative](#no-sharepoint-alternative).

## 2. Create the private SharePoint site and List

1. Go to the SharePoint start page in your own M365 tenant and select **Create site**.
2. Create a **Team site** named `Parent Calendar` (or similar), set its privacy to **Private**, and keep its membership limited to you.
3. In the new site, select **New > List > Blank list**. Name it `Calendar Events`.
4. Keep the standard `Title` field. Add the columns below **using the exact names shown**. The publisher reads SharePoint internal field names, which are set when a field is created; do not use spaces or rename a field later.

| Name | Type | Required configuration |
|---|---|---|
| `AcademicYear` | Single line of text | Required. Enter `2026-27` for the first feed. |
| `Audience` | Choice | Allow multiple selections. Add `School-wide` and `El Capitan`. |
| `EventStart` | Date and time | Required. For an all-day event, use a date-only value. |
| `EventEnd` | Date and time | Required. For all-day events, enter the final included date. |
| `AllDay` | Yes/No | Required. |
| `Location` | Single line of text | Optional, parent-facing. |
| `Description` | Multiple lines of text | Plain text; optional and parent-facing. |
| `Status` | Choice | `Draft`, `Approved`, `Cancelled`; set the default to `Draft`. |
| `ExternalEventId` | Single line of text | Required and unique. For example, `2026-27-elcap-y6-production`. |
| `SourceReference` | Multiple lines of text | Private source/communication reference; never published. |
| `ReviewNote` | Multiple lines of text | Private clarification record; never published. |

5. In the site's regional settings, select a UK locale and time zone. Enter timed events in local UK time.
6. Create one initial **Draft** record for a known El Capitan event. Use `School-wide` only for an event intended for every parent. Do not mark any uncertain or `TBC` item Approved.

### Event lifecycle

| Status | Effect |
|---|---|
| `Draft` | Never published. Use for incomplete, `TBC`, or unreviewed events. |
| `Approved` | Published when its academic year and audience match the feed. |
| `Cancelled` | Publishes an iCalendar cancellation for an already released event. Do not delete a published record. |

`ExternalEventId` becomes the event's stable iCalendar UID. Never change it once the event has been published. For all-day events, `EventEnd` is inclusive: a one-day event has the same start and end date.

## 3. Register the publishing application

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com/) in your own tenant.
2. Go to **Identity > Applications > App registrations > New registration**.
3. Name it `The Hills Calendar Publisher`, select **Accounts in this organizational directory only**, then select **Register**.
4. Copy the **Application (client) ID** and **Directory (tenant) ID** from the Overview page. Keep them for [GitHub configuration](#6-configure-github).
5. Go to **Certificates & secrets > Client secrets > New client secret**. Give it a descriptive expiration, such as `GitHub Actions calendar publisher`, then copy its **Value** immediately. It cannot be shown again.
6. Go to **API permissions > Add a permission > Microsoft Graph > Application permissions**, add **`Sites.Selected`**, then select **Grant admin consent**.

`Sites.Selected` grants no access by itself. The next section grants this application read access to only the private site you created.

## 4. Grant read access to the private site

Run the following in PowerShell while signed in as an administrator of your personal tenant. The command uses the [PnP PowerShell site-permission cmdlet](https://pnp.github.io/powershell/cmdlets/Grant-PnPEntraIDAppSitePermission.html).

```powershell
Install-Module PnP.PowerShell -Scope CurrentUser
Connect-PnPOnline -Url "https://<tenant>.sharepoint.com/sites/<parent-calendar-site>" -Interactive
Grant-PnPEntraIDAppSitePermission `
  -AppId "<application-client-id>" `
  -DisplayName "The Hills Calendar Publisher" `
  -Permissions Read
```

Replace the placeholders with your site URL and the **Application (client) ID** from the app registration. When authentication completes, the application can read this site only. Do not grant `Write`, `Manage`, or `FullControl`.

If your installed PnP module requires you to provide a client ID to authenticate, follow its prompt using an Entra application you control. The interactive account performing this grant needs the delegated Microsoft Graph permission documented by the cmdlet (`Sites.FullControl.All`).

## 5. Get the SharePoint identifiers

The publisher needs Graph identifiers, not the site URL or List display name.

1. Sign in to [Microsoft Graph Explorer](https://developer.microsoft.com/graph/graph-explorer) with your personal tenant administrator account.
2. Run this request, replacing the placeholders:

   ```http
   GET https://graph.microsoft.com/v1.0/sites/<tenant>.sharepoint.com:/sites/<parent-calendar-site>?$select=id,webUrl
   ```

   Copy the returned `id` value as `SHAREPOINT_SITE_ID`.

3. Run this request, replacing `<site-id>` with the value just copied:

   ```http
   GET https://graph.microsoft.com/v1.0/sites/<site-id>/lists?$select=id,displayName
   ```

   Find the `Calendar Events` entry and copy its `id` value as `SHAREPOINT_LIST_ID`.

Keep these values in GitHub Actions secrets. They are not passwords, but should not be placed in public documentation or committed configuration.

## 6. Configure GitHub

### Create and push the repository

If this directory is not already connected to GitHub, create an empty repository in your GitHub account. Choose a visibility compatible with your desired public Pages site, then run:

```powershell
git init
git add .
git commit -m "Create parent calendar publisher"
git branch -M main
git remote add origin "https://github.com/<owner>/<repository>.git"
git push -u origin main
```

Do not commit a populated `.env` file. `.gitignore` already excludes it.

### Add Actions secrets

In the GitHub repository, go to **Settings > Secrets and variables > Actions > New repository secret**. Add:

| Secret | Value |
|---|---|
| `AZURE_TENANT_ID` | The Entra Directory (tenant) ID. |
| `AZURE_CLIENT_ID` | The Entra Application (client) ID. |
| `AZURE_CLIENT_SECRET` | The client-secret **value**, not its secret ID. |
| `SHAREPOINT_SITE_ID` | The Microsoft Graph site ID. |
| `SHAREPOINT_LIST_ID` | The Microsoft Graph List ID. |

The workflow fixes `CALENDAR_ACADEMIC_YEAR` to `2026-27` and `CALENDAR_CLASS` to `El Capitan`. Change the academic-year value in `.github/workflows/publish-calendar.yml` during annual rollover. Adding another class feed requires a separate publisher/output configuration.

### Enable GitHub Pages

1. In **Settings > Pages**, set **Source** to **GitHub Actions**.
2. Confirm that the deployed Pages site can be public. The site publishes only event titles, dates/times, locations, and descriptions entered in the parent-facing fields.
3. In **Actions**, select **Publish El Capitan calendar** and choose **Run workflow**.

The workflow runs automatically every day at 05:00 UTC and can be run manually after an urgent, confirmed change.

## 7. First publication checklist

Before running the workflow:

1. Check that every intended record has `AcademicYear` set to `2026-27`.
2. Ensure each event has `School-wide` or `El Capitan` in `Audience`.
3. Confirm that every `Approved` record has a title, immutable external ID, start, end, and all-day value.
4. Keep all uncertain items as `Draft`.
5. Check the original communication before approving each transcribed event.

After a successful workflow, open the GitHub Pages URL shown in the deployment. The page provides:

- A `webcal:` link for Apple Calendar and Outlook subscription.
- A direct HTTPS `.ics` link for Google Calendar's **Other calendars > From URL** option.

Subscribe using the public URL in Apple Calendar, Google Calendar, and Outlook. Check a timed event, an all-day event, and a school-wide event. Calendar providers control their own subscription refresh intervals, so a change may not appear immediately.

## 8. Troubleshooting

| Symptom | Likely cause and resolution |
|---|---|
| SharePoint is not available in your M365 subscription | Do not use a school tenant. Follow the [alternative](#no-sharepoint-alternative). |
| Token request fails in the Action | Check the tenant ID, client ID, and client-secret **value**. Confirm the secret has not expired and `Sites.Selected` received admin consent. |
| Graph request returns 403 | The app has not received the separate site-level read grant, or the site/List IDs are incorrect. Repeat [Grant read access](#4-grant-read-access-to-the-private-site). |
| The workflow reports a malformed event | Correct the listed Approved or Cancelled SharePoint item. Required records need title, external ID, start, end, and all-day fields; timed end must follow timed start. |
| The Pages URL is missing or 404 | In GitHub **Settings > Pages**, choose **GitHub Actions**, then rerun the workflow and check its deployment job. |
| A calendar app shows duplicate events | Do not change `ExternalEventId` after publication. Restore the original value and republish. |

## 9. Routine operation

Add new information as `Draft`, compare it with the original school communication, then move complete parent-facing records to `Approved`. Run the workflow manually for urgent changes or allow the daily run to publish them. To cancel an event, change its status to `Cancelled` and retain the same external ID.

For annual rollover, copy only confirmed events into a new academic year, allocate new external IDs for new logical events, update the workflow's academic-year value, and retain the prior year's feed for a documented period.

## No-SharePoint alternative

The current publisher reads a private SharePoint List and cannot publish from another source without a code change. If your personal subscription lacks SharePoint Online, the safe immediate option is to retain the Word document and wait rather than use a school account.

A future file-backed mode can maintain only parent-facing event fields in a local structured data file and publish with GitHub Pages. Such a file must not include `SourceReference`, `ReviewNote`, or other private data because it would be committed to the repository. Plan and implement that mode separately before relying on it.
