# Your OS

A Windows desktop workspace for following the things you care about.

## Status

Early source release. The core workspace is working, but expect small changes as the project settles. The next focus is an overlay/external-display mode and a packaged Windows build.

## Data and privacy

Interests, saved stories, and notes are stored locally by the app in Electron's per-user data folder. The repository does not contain user data. News is fetched through RSS/Atom feeds; no API key is required for the built-in Google News and Bing News sources.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, review expectations, and good places to start. Issues and pull requests are welcome.

## First version
- Open a homepage with a highlight card for each interest; click a card or "Open feed" to load that interest's live news.
- Create and switch between interest tabs.
- Fetch live Google News, Bing News, and optional custom HTTPS RSS/Atom feeds for each interest, merging available results.
- Search/filter loaded stories, save stories locally, and filter to saved stories.
- Keep interests, saved stories, and any legacy notes in Electron's local per-user data.
- Stories open in your default browser; feed data is fetched in the main process and rendered as text.

## Run it

1. Install Node.js (LTS) if it is not installed.
2. From this folder, run `npm install`.
3. Run `npm start` to open the desktop app.
4. Run `npm test` to run the automated tests.

The app stores its data in Electron's per-user application-data folder, separate from the Git repository.

## License

MIT. See [LICENSE](LICENSE).
