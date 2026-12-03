# Multi-platform project planning

The user approved the platform selection, feature mapping and launch-strategy extension on 2 December 2026.

## Behavior

- Separate work type (new build or improvement) from delivery platforms: Website, Web application, Android, iOS and Backend/API. Select several in one project.
- Map each named feature to its required platforms. Unspecified inferred features apply to all selected targets. Shared backend implementation is generated once per backend-scoped feature.
- When Android and iOS are selected, explicitly choose a shared mobile codebase or separate native apps. Shared implementation is counted once, with device-specific verification and separate store/release work.
- Choose a joint release or a staged release and its first client platform. Shared backend deployment precedes dependent client deployments. Staged client releases follow the selected order but do not wait for later clients' QA.
- Milestones have explicit dependencies; sign-off follows those dependencies rather than their position in a list. Existing plans without dependency metadata retain their previous sequential gate behavior.
- Keep estimates and scheduling capacity-aware. Task dependencies enforce cross-platform integration and release order. Milestones/tasks display target context in the workspace.

## Compatibility

Keep the legacy `kind` and `features` API fields accepted. New configuration is stored in each project's existing JSON document, without resetting SQLite or rewriting approved records. Existing milestones and tasks can omit platform/dependency metadata. New plans use explicit scope data. Active-plan regeneration remains out of scope.

## Validation

Reject empty/duplicate platform selections, feature scopes outside the selected platforms, duplicate feature names, empty mapped feature targets, invalid launch order, task or milestone cycles, and invalid dependency references. Check the widest supported configuration as well as common Website + Android + iOS + API plans.

Verify backend de-duplication, shared/separate mobile effort, staged release independence, joint release gates, shared capacity limits, milestone sign-off dependencies, old record readability, structured AI validation, and HTTP persistence/rendering of the new configuration.

## Verification

Implemented in the local alpha. All 23 domain tests, TypeScript checks and production build passed. Isolated HTTP smoke verified multi-platform persistence and server rendering alongside the existing acceptance workflow. Visual browser checks remain pending because the supported browser host was unavailable; no live AI credentials were used.
