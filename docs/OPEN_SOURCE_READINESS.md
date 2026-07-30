# Open-source readiness

This repository was prepared as a clean-history public export.

## Completed

- removed the bundled resume and all references to a specific candidate
- replaced personal positioning with a generic, editable template
- kept only fictional fixtures and reviewed the tracked screenshots
- ignored resumes, private files, local databases, CSV exports, and environment files
- added an MIT license, contribution guidance, a code of conduct, a security
  policy, and privacy guidance
- verified lint, TypeScript, and the complete test suite
- scanned the publishable tree for known identity strings, phone-number
  patterns, local user paths, and common secret formats

## Publishing

Push this clean root commit to a new empty public repository. Do not change the
visibility of a repository that still contains the original private history.
If replacing an existing private repository, first remove every old branch,
tag, release asset, fork, and cached artifact that can reference the private
history, then verify the remote independently before making it public.

Enable GitHub secret scanning, Dependabot alerts, private vulnerability
reporting, and branch protection after publishing.
