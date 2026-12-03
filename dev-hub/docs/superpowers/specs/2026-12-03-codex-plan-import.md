# External Codex plan import

The user replaced the in-app AI discovery proposal with this explicit workflow: provide one format to another Codex chat, prepare the full plan there, upload the resulting file into Dev Hub and populate its details. The user asked to continue implementing it. No additional design approval is needed for the narrowed scope.

Use versioned JSON (`dev-hub.plan`, schemaVersion 1), with a downloadable schema, valid example/template and Codex instructions. Markdown/PDF prose cannot deterministically populate tasks and dependencies without interpretation; JSON is the supported upload format. No in-app AI or repo analysis is added.

The file contains project metadata, detailed features (including later scope), risks/questions, and the actual milestone/deliverable/task plan. Preview and validate before creating a new draft. Imported plans are hydrated directly, never replaced with generated generic tasks. Preserve requirements, flows and source notes in the project brief. Imported work always starts unaccepted and requires the existing approval/review workflow. Existing team capacity calculates dates; supplied target/start dates are retained. Team records are not created from untrusted files.

Upload limit: 500 KB. Dedicated import JSON endpoint limit: 512 KB; other endpoints retain 96 KB. Reject unknown fields, bad versions, duplicate/unknown references, dependency cycles, missing selected-feature coverage and inverted estimates/dates. Keep 200 detailed features, 20 milestones and 320 tasks maximum; no silent truncation. Files can retain later features outside the current delivery platforms. Included work must match the selected delivery platforms. Re-uploading the identical normalized file opens its existing project, avoiding duplicate commitments.

Keep the manual planner available. Use the existing design system and native file input. Import preview fills editable name, brief, dates and repository while showing all platform choices, features and milestones. Detailed tasks/criteria remain editable in the existing draft workspace after import. Store the normalized source with the project so no feature detail is discarded.

Implementation sequence: (1) shared document contract and validation, (2) portable kit and download endpoint, (3) transactional imported-draft storage and API, (4) upload/preview and retained-feature UI, (5) domain/API/build checks against isolated data. The earlier product discovery/AI design is deferred.
