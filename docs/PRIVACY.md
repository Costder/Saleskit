# Privacy and safe publishing

JobPilot can process highly personal job-search data. A public fork must contain
only fictional fixtures and generic templates.

## Never commit

- resumes, cover letters, contact exports, or inbox contents
- production databases, database dumps, CSV exports, or application logs
- `.env` files, API keys, OAuth tokens, cookies, or private deployment URLs
- real names, email addresses, phone numbers, profile URLs, or local user paths

Use `example.com`, `example.org`, or `.example` domains in tests and demos.
Store a resume outside the repository and point `RESUME_FILE_PATH` to it at
runtime.

## Before publishing

Run a secret scanner against the full Git history, review tracked binary files,
and inspect screenshots for visible personal data. If sensitive data ever
entered Git history, publish from a new clean-history repository or rewrite the
history before changing visibility. Deleting a file in a later commit is not
enough.
