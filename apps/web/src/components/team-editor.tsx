"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, Users } from "lucide-react";
import { roles, type Member } from "@/lib/model";
import { Button, Dialog, Message, mutate } from "./ui";

export function TeamEditor({ members, canManage = true }: { members: Member[]; canManage?: boolean }) {
  const router = useRouter(); const [editing, setEditing] = useState<Member | "new" | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [confirmRemove, setConfirmRemove] = useState(false);
  function open(value: Member | "new") { setEditing(value); setError(""); setConfirmRemove(false); }
  async function remove(target: Member) {
    if (!confirmRemove) { setConfirmRemove(true); return; }
    setBusy(true); setError("");
    try { await mutate("/api/team", { id: target.id }, "DELETE"); setEditing(null); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not remove team member"); setConfirmRemove(false); } finally { setBusy(false); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const f = new FormData(event.currentTarget); setBusy(true); setError("");
    try {
      await mutate("/api/team", { id: editing && editing !== "new" ? editing.id : undefined, name: String(f.get("name")), role: String(f.get("role")), hoursPerWeek: Number(f.get("hours")) });
      setEditing(null); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save team member"); } finally { setBusy(false); }
  }
  const member = editing && editing !== "new" ? editing : null;
  return <><div className="page-header"><div><p className="eyebrow">Plan against real capacity</p><h1>Team & availability</h1><p>How much time can each person actually give to project work? Existing approved commitments share this capacity.</p></div><Button disabled={!canManage} variant="primary" onClick={() => open("new")} title={canManage ? undefined : "Only a Lead changes the team"}><Plus size={16} />Add member</Button></div>
    {members.length ? <div className="panel">{members.map((m) => <article className="team-row" key={m.id}><span className="avatar">{m.name.split(" ").map((s) => s[0]).join("").slice(0, 2).toUpperCase()}</span><div><strong style={{ fontSize: 14 }}>{m.name}</strong><p>{m.role} · {m.hoursPerWeek} hours/week for project work</p></div><Button disabled={!canManage} variant="quiet" aria-label={`Edit ${m.name}`} onClick={() => open(m)}>Edit</Button></article>)}</div> : <div className="panel empty"><div className="empty-icon"><Users size={24} strokeWidth={1.5} /></div><h2>Begin with yourself.</h2><p>Add yourself as the lead, then add the developers who will work on projects. Use actual available hours rather than total office hours.</p><Button variant="primary" disabled={!canManage} onClick={() => open("new")}>Add your first team member</Button></div>}
    <div className="message" style={{ marginTop: 24 }}>Availability changes recalculate draft plans. Approved plans keep their original commitments for review. Set 0 hours for a person who is unavailable. Removing someone is possible only before they have delivery history; otherwise set their hours to 0. Sign-in accounts are managed in Settings.</div>
    <Dialog open={Boolean(editing)} onClose={() => !busy && setEditing(null)} title={member ? "Edit team availability" : "Add team member"}>{editing ? <form onSubmit={save} className="form-stack" key={member?.id ?? "new"}>{error ? <Message error>{error}</Message> : null}<label className="field">Name<input name="name" defaultValue={member?.name ?? ""} required maxLength={80} autoComplete="name" /></label><div className="field-row"><label className="field">Role<select name="role" defaultValue={member?.role ?? (members.length ? "Full-stack" : "Lead")}>{roles.map((r) => <option key={r}>{r}</option>)}</select></label><label className="field">Available hours/week<input name="hours" type="number" min={0} max={40} step={0.5} defaultValue={member?.hoursPerWeek ?? 24} required /><small>Capacity shared across project work.</small></label></div><div className="dialog-actions">{member ? <Button type="button" variant="danger" busy={busy && confirmRemove} disabled={busy} onClick={() => remove(member)} style={{ marginRight: "auto" }}>{confirmRemove ? `Confirm: remove ${member.name}` : "Remove from team"}</Button> : null}<Button type="button" variant="quiet" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button><Button type="submit" variant="primary" busy={busy && !confirmRemove}>Save member</Button></div></form> : null}</Dialog></>;
}
