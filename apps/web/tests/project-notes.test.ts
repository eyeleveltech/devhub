import test from "node:test";
import assert from "node:assert/strict";
import { WorkspaceStore, NOTES_LIMIT } from "../src/lib/store";
import { previewWorkspaceRestore, restoreBusinessRecords } from "../src/lib/workspace-backup";
import { allTasks } from "../src/lib/model";
import example from "../src/lib/plan-example.json";

function setup() {
  const store = new WorkspaceStore(":memory:");
  const lead = store.saveMember({ name: "Akmal", role: "Lead", hoursPerWeek: 31 });
  const project = store.importPlan(example, "plan.json");
  return { store, lead, project };
}

test("project notes and team rules save with versions, size limits and a history line", () => {
  const { store, project } = setup();
  try {
    assert.deepEqual(store.projectNotes(project.id), { text: "", version: 0, updatedAt: null, updatedBy: null });
    const notes = store.saveProjectNotes(project.id, "  Stack: Next.js. Never push to main.  ", 0, "Akmal");
    assert.equal(notes.text, "Stack: Next.js. Never push to main.");
    assert.equal(notes.version, 1); assert.equal(notes.updatedBy, "Akmal");
    assert.match(store.activity(project.id)[0].message, /Project notes updated · by Akmal/);
    assert.throws(() => store.saveProjectNotes(project.id, "Other", 0, "Akmal"), /changed since/);
    assert.throws(() => store.saveProjectNotes(project.id, "x".repeat(NOTES_LIMIT + 1), 1, "Akmal"), /under/);
    assert.equal(store.saveProjectNotes(project.id, "Stack: Next.js. Never push to main.", 1, "Akmal").version, 1, "unchanged text is not a new version");
    assert.throws(() => store.projectNotes("00000000-0000-4000-8000-000000000000"), /not found/i);
    const rules = store.saveTeamRules("Write commit messages in English.", 0, "Akmal");
    assert.equal(store.teamRules().text, rules.text);
    assert.throws(() => store.saveTeamRules("Again", 0, "Akmal"), /changed since/);
  } finally { store.close(); }
});

test("history lines made through an agent key carry its label", () => {
  const { store, lead, project } = setup();
  try {
    const p = store.act(project.id, { action: "setTracking", version: project.version, trackingMode: "flexible", primaryOwnerId: lead.id, helperIds: [] });
    store.asAgent("Akmal via Claude", () => store.saveProjectNotes(project.id, "Notes", 0, "Akmal via Claude"));
    const latest = store.activity(project.id);
    assert.equal(latest[0].via, "Akmal via Claude");
    assert.equal(latest[1].via, null, "browser changes stay unmarked");
    assert.ok(p.version > project.version);
    assert.equal(store.activity(project.id, 1).length, 1);
    // The label never outlives the call, even when it throws.
    assert.throws(() => store.asAgent("Akmal via Claude", () => store.saveProjectNotes(project.id, "Late", 0, "x")));
    store.saveProjectNotes(project.id, "Browser edit", 1, "Akmal");
    assert.equal(store.activity(project.id)[0].via, null);
  } finally { store.close(); }
});

test("notes, team rules and agent labels survive export and restore; older backups keep current notes", () => {
  const { store, project } = setup();
  try {
    store.asAgent("Akmal via Claude", () => store.saveProjectNotes(project.id, "Use pnpm.", 0, "Akmal via Claude"));
    store.saveTeamRules("Never push to main.", 0, "Akmal");
    const saved = store.exportData();
    assert.equal(saved.projectNotes.length, 1);
    store.saveProjectNotes(project.id, "Changed later", 1, "Akmal"); store.saveTeamRules("Changed later", 1, "Akmal");
    restoreBusinessRecords(store, saved, previewWorkspaceRestore(store, saved).fingerprint);
    assert.equal(store.projectNotes(project.id).text, "Use pnpm.");
    assert.equal(store.teamRules().text, "Never push to main.");
    assert.ok(store.activity(project.id).some((a) => a.via === "Akmal via Claude"));

    const older = structuredClone(saved) as Record<string, unknown>;
    delete older.projectNotes; delete older.teamRules;
    for (const a of older.activity as Record<string, unknown>[]) delete a.via;
    store.saveProjectNotes(project.id, "Kept", 1, "Akmal");
    restoreBusinessRecords(store, older, previewWorkspaceRestore(store, older).fingerprint);
    assert.equal(store.projectNotes(project.id).text, "Kept", "a backup without notes keeps the current notes");
    assert.equal(store.teamRules().text, "Never push to main.");

    const bad = structuredClone(saved); bad.projectNotes[0].projectId = "99999999-9999-4999-8999-999999999999";
    assert.throws(() => previewWorkspaceRestore(store, bad), /unknown project/);
    assert.ok(allTasks(store.project(project.id).plan).length > 0);
  } finally { store.close(); }
});
