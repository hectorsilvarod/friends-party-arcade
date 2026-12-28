# Contributing

Contributions are welcome — new game modes, prompt packs, themes, accessibility improvements, and bug fixes!

## Before Opening a Pull Request
1. Never commit `friends.local.json`, `.env`, personal friend photos in `local-assets/avatars/`, or generated audio in `public/audio/generated/`.
2. Keep all default prompts and characters 100% fictional and friendly.
3. Run the verification suite locally:
   ```bash
   npm run validate-config
   npm test
   npm run privacy-check
   ```
