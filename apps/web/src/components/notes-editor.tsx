"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { Button, Message, mutate } from "./ui";

type Notes = { text: string; version: number; updatedAt: string | null; updatedBy: string | null };
const LIMIT = 20_000;
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Markdown-ish notes everyone reads and a Lead edits: project notes, or the team rules. Agents read the same text. */
export function NotesEditor({ title, description, initial, endpoint, canEdit, placeholder, empty }: {
  title: string; description: string; initial: Notes; endpoint: string; canEdit: boolean; placeholder: string; empty: string;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(initial);
  const [editing, setEditing] = useState(false); const [draft, setDraft] = useState(initial.text);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [saved, setSaved] = useState(false);
  async function save() {
    setBusy(true); setError(""); setSaved(false);
    try {
      const result = await mutate<{ notes?: Notes; rules?: Notes }>(endpoint, { text: draft, version: notes.version }, "PUT");
      const next = result.notes ?? result.rules!; setNotes(next); setDraft(next.text); setEditing(false); setSaved(true); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(false); }
  }
  return <section className="panel panel-pad form-stack notes-panel" aria-label={title}>
    <div className="section-heading" style={{ marginBottom: 0 }}>
      <div><h2>{title}</h2><p>{description}</p></div>
      {canEdit && !editing ? <Button className="button-small" onClick={() => { setDraft(notes.text); setEditing(true); setSaved(false); }}><Pencil size={14} />{notes.text ? "Edit" : "Write"}</Button> : null}
    </div>
    {error ? <Message error>{error}</Message> : null}
    {saved ? <Message>Saved. Agents read the new version the next time they open this.</Message> : null}
    {editing ? <>
      <label className="field">{title}<textarea rows={14} value={draft} maxLength={LIMIT} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} autoFocus /><small>{draft.length.toLocaleString("en-IN")} of {LIMIT.toLocaleString("en-IN")} characters. Plain text or Markdown.</small></label>
      <div className="form-foot"><Button variant="primary" onClick={save} busy={busy}>Save</Button><Button variant="quiet" onClick={() => { setEditing(false); setError(""); }} disabled={busy}>Cancel</Button></div>
    </> : notes.text ? <div className="notes-text body-copy">{notes.text}</div> : <p className="subtle-label">{empty}</p>}
    {notes.updatedAt && !editing ? <p className="subtle-label">Last changed {when(notes.updatedAt)}{notes.updatedBy ? ` by ${notes.updatedBy}` : ""}</p> : null}
  </section>;
}
