# Beta handoff and feedback

Status: the source is public, but the Windows installer is not distributed publicly yet. A beta should be invite-only.

## Invite-only handoff note

Copy/paste and adapt:

> Hey — I’m testing an early Windows build of **Your OS**, a local news dashboard. I’m looking for a few people to try it and tell me what breaks. It’s an unsigned beta build, so Windows may show an “Unknown publisher” warning. Only run it if you’re comfortable running software you didn’t pay for and can report problems. It takes about 15–20 minutes: install it, create one interest, load its feed, save/remove a story, then tell me what annoyed you or what broke.

Do not send the installer to strangers or post it publicly. Send it only to people you can directly follow up with.

## Before sending

1. Build from a clean checkout:

   ```bash
   npm ci
   npm run dist
   ```

2. Confirm the installer exists and is non-trivial in size:

   ```text
   dist/Your OS Setup 0.1.0-beta.1.exe
   ```

3. Create a SHA-256 checksum:

   ```powershell
   Get-FileHash "dist\Your OS Setup 0.1.0-beta.1.exe" -Algorithm SHA256
   ```

4. Attach the installer to a private GitHub pre-release or send it directly to a vetted person. Include the checksum and the SmartScreen note.
5. Keep the installer out of public releases, public posts, and CI artifact links used as long-term downloads.

## Self-test checklist

Run these from a clean install with isolated user data where possible:

- Install the installer into a scratch directory.
- Launch the installed app and confirm the first-run/empty state renders.
- Create an interest and load its live feed.
- Search/filter stories and open the feed.
- Save a story and confirm it appears under saved.
- Remove a saved story and confirm it disappears.
- Add a custom HTTPS RSS/Atom feed, load it, then remove it.
- Restart the app and confirm interests, saved stories, and settings persist.
- Test the app on a second Windows account or a clean VM if practical.
- Uninstall and confirm the expected data behavior. This build preserves app data on uninstall by design; reset by deleting the app's Electron user-data folder if a clean reset is needed.

## Feedback template

```text
Version: 0.1.0-beta.1
Windows build:
What you did:
Expected:
Actual:
How often:
Steps to reproduce:
Screenshot or short screen recording:
Notes:
```

Do not include passwords, tokens, private feed credentials, or personal data in feedback. If an error message contains a URL with credentials, redact it before sending.