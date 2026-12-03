# Shared design tokens

`design-tokens.json` defines the shared graphite/porcelain colors, typography, spacing and control sizes. `@devhub/design-tokens/tokens.json` is the supported package export. The web application's prepare step reads this export and generates `src/app/tokens.css`.

`design-tokens.css` is the reference CSS representation used alongside the [design manual](../../docs/design/DESIGN.md). A future mobile client can consume or adapt the JSON without importing web application code. No mobile application is scaffolded yet.
