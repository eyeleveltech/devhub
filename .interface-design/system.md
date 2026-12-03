# Dev Hub interface design

The application name **Dev Hub** is user-confirmed. The visual system is proposed for review.

Read [the design manual](../docs/design/DESIGN.md) before designing application screens. It contains the intent, screen hierarchy, components, states, typography, density, accessibility and responsive rules. Use [the token source](../packages/design-tokens/design-tokens.json); [the generated CSS](../packages/design-tokens/design-tokens.css) and [design preview](../docs/design/design-preview.html) derive from it.

Direction v0.2: a precise studio workbench in graphite and porcelain. The user rejected the original forest/lime palette. Use monochrome main actions, closely spaced neutral surface tones, fine separators and a restrained steel-blue checkpoint highlight. Status badges have neutral surfaces and text with small semantic markers. Use a 4px spacing unit, 40px pointer controls with 16px inline padding, 44px touch targets, 52px rows and 224px desktop navigation. Working content is 14px; secondary metadata is 12–13px. Headings use Segoe UI Variable Display, body uses Segoe UI Variable Text, code references use Cascadia Mono/Consolas, with system fallbacks. The specimen opens in graphite; the eventual product follows the system or a saved preference.

Signature: the milestone delivery trace connects the promised result, acceptance count, owner, health reason and evidence. Keep plan approval, task state, delivery health and repository evidence distinct. Generated plans remain visibly Draft until approved.

Use the manual as the source of truth rather than accumulating duplicate component rules here. The preview contains sample data and no real application services. Do not treat it as product implementation or as an approved final visual direction.
