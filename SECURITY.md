# Security Policy

## Local Network Design
Friends Party Arcade is designed to run on a **trusted home Wi-Fi network** (or a temporary private tunnel shared only with friends).

- Private prompt answers and secret roles are sent only to the TV host and the relevant phone controller view.
- `friends.local.json`, `.env`, and `local-assets/avatars/` are gitignored so personal friend details and optional API keys are never pushed to GitHub.
- All user-provided strings from config files are HTML-escaped before rendering.

## Reporting a Vulnerability
If you discover a security issue, please open a private GitHub Security Advisory on this repository rather than posting exploit details publicly.
