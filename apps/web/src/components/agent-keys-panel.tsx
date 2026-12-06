"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Bot, Check, Copy, KeyRound, Plus } from "lucide-react";
import type { AgentKeyView } from "@/lib/agent-key-views";
import { Badge, Button, Dialog, Message, mutate } from "./ui";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Ready-to-paste setup for each agent. With no key (sign-in off on this server) the header is left out. */
export function setupSnippets(origin: string, token: string | null) {
  const url = `${origin}/api/mcp`;
  const secret = token ?? "";
  return [
    { id: "claude", name: "Claude Code", where: "Run in a terminal:", code: `claude mcp add --transport http --scope user devhub ${url}${token ? ` --header "Authorization: Bearer ${secret}"` : ""}` },
    { id: "codex", name: "Codex", where: token ? "Save the key in an environment variable, then add this to ~/.codex/config.toml:" : "Add this to ~/.codex/config.toml:", code: `${token ? `# Windows: setx DEVHUB_KEY "${secret}"\n# macOS / Linux: add  export DEVHUB_KEY="${secret}"  to your shell profile\n\n` : ""}[mcp_servers.devhub]\nurl = "${url}"${token ? `\nbearer_token_env_var = "DEVHUB_KEY"` : ""}` },
    { id: "antigravity", name: "Antigravity", where: "Open Antigravity's MCP server settings and add this to mcp_config.json:", code: JSON.stringify({ mcpServers: { devhub: token ? { serverUrl: url, headers: { Authorization: `Bearer ${secret}` } } : { serverUrl: url } } }, null, 2) },
  ];
}

export function CopyBlock({ code, label }: { code: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="code-block"><pre><code>{code}</code></pre>
    <Button variant="quiet" className="button-small code-copy" aria-label={`Copy ${label}`} onClick={async () => { try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* Clipboard blocked: the text can still be selected. */ } }}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}</Button>
  </div>;
}

export function SetupGuide({ origin, token }: { origin: string; token: string | null }) {
  const snippets = setupSnippets(origin, token);
  const [tab, setTab] = useState(snippets[0].id);
  const shown = snippets.find((s) => s.id === tab)!;
  return <div className="stack-sm">
    <div className="segmented" role="tablist" aria-label="Agent">{snippets.map((s) => <button key={s.id} role="tab" aria-selected={s.id === tab} className={s.id === tab ? "active" : ""} onClick={() => setTab(s.id)}>{s.name}</button>)}</div>
    <p className="subtle-label">{shown.where}</p>
    <CopyBlock code={shown.code} label={`${shown.name} setup`} />
    <p className="subtle-label">Then ask your agent something like &ldquo;Check my work in Dev Hub&rdquo;. It reads the team rules and project notes before it starts.</p>
  </div>;
}

function KeyRow({ k, onRevoke, busy, showOwner }: { k: AgentKeyView; onRevoke: (k: AgentKeyView) => void; busy: boolean; showOwner: boolean }) {
  return <li className={`key-row${k.revokedAt ? " revoked" : ""}`}>
    <div className="key-main">
      <strong>{showOwner ? `${k.owner} · ` : ""}{k.label}</strong>
      <span className="subtle-label">Created {when(k.createdAt)} · {k.revokedAt ? `revoked ${when(k.revokedAt)}` : k.lastUsedAt ? `last used ${when(k.lastUsedAt)}` : "not used yet"}</span>
      {k.actions.length ? <details className="key-actions"><summary>Recent changes ({k.actions.length})</summary><ul>{k.actions.map((a, i) => <li key={`${a.at}-${i}`}><span>{a.summary}</span><time dateTime={a.at} className="subtle-label">{when(a.at)}</time></li>)}</ul></details> : null}
    </div>
    <div className="key-side">
      {k.revokedAt ? <Badge tone="stale">Revoked</Badge> : k.unused ? <Badge tone="warning">Unused 90+ days</Badge> : <Badge tone="success">Active</Badge>}
      {!k.revokedAt ? <Button variant="danger" className="button-small" disabled={busy} onClick={() => onRevoke(k)}>Revoke</Button> : null}
    </div>
  </li>;
}

/** Your agent keys: create one per agent or machine, see what each did, revoke any at once. */
export function AgentKeysPanel({ mine, others, origin, local, isLead }: { mine: AgentKeyView[]; others: AgentKeyView[]; origin: string; local: boolean; isLead: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [created, setCreated] = useState<{ label: string; token: string } | null>(null);
  const [confirm, setConfirm] = useState<AgentKeyView | null>(null);
  const active = mine.filter((k) => !k.revokedAt).length;

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const label = String(new FormData(event.currentTarget).get("label") ?? "");
    try { const result = await mutate<{ key: { label: string }; token: string }>("/api/agent-keys", { label }); setCreated({ label: result.key.label, token: result.token }); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not create the key"); } finally { setBusy(false); }
  }
  async function revoke(k: AgentKeyView) {
    setBusy(true); setError("");
    try { await mutate(`/api/agent-keys/${k.id}`, {}, "DELETE"); setConfirm(null); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not revoke the key"); } finally { setBusy(false); }
  }
  const close = () => { if (busy) return; setOpen(false); setCreated(null); setError(""); };

  if (local) return <section className="panel panel-pad form-stack">
    <div><h2>Connect an agent on this computer</h2><p className="subtle-label" style={{ marginTop: 6 }}>Sign-in is not set up on this server, so agents connect without a key and act as the local Lead. On the shared server every person uses their own key.</p></div>
    <SetupGuide origin={origin} token={null} />
  </section>;

  return <>
    <section className="panel panel-pad form-stack" aria-labelledby="keys-title">
      <div className="section-heading keys-heading" style={{ marginBottom: 0 }}>
        <div><h2 id="keys-title">Your agent keys</h2><p>One key per agent or computer. A key lets that agent act as you, with your permissions. {active} of 5 in use.</p></div>
        <Button variant="primary" onClick={() => { setError(""); setCreated(null); setOpen(true); }} disabled={active >= 5}><Plus size={16} />New key</Button>
      </div>
      {error && !open && !confirm ? <Message error>{error}</Message> : null}
      {mine.length ? <ul className="key-list">{mine.map((k) => <KeyRow key={k.id} k={k} busy={busy} showOwner={false} onRevoke={setConfirm} />)}</ul>
        : <div className="key-empty"><KeyRound size={20} aria-hidden="true" /><p>No keys yet. Create one, paste the setup into Claude Code, Codex or Antigravity, and your agent can read your projects and update your tasks here.</p></div>}
    </section>
    {isLead && others.length ? <section className="panel panel-pad form-stack" aria-labelledby="team-keys-title">
      <div><h2 id="team-keys-title">Everyone&rsquo;s keys</h2><p className="subtle-label" style={{ marginTop: 6 }}>Revoke a key that is lost, shared, or no longer used. It stops working at once.</p></div>
      <ul className="key-list">{others.map((k) => <KeyRow key={k.id} k={k} busy={busy} showOwner onRevoke={setConfirm} />)}</ul>
    </section> : null}

    <Dialog open={open} onClose={close} title={created ? `Key "${created.label}" is ready` : "New agent key"}>
      {created ? <div className="form-stack">
        <Message><strong>Copy this key now.</strong> Dev Hub keeps only a fingerprint of it, so it cannot be shown again. Treat it like a password: do not paste it into chats, tickets or code.</Message>
        <CopyBlock code={created.token} label="key" />
        <SetupGuide origin={origin} token={created.token} />
        <div className="dialog-actions"><Button variant="primary" onClick={close}><Check size={16} />Done</Button></div>
      </div> : <form onSubmit={create} className="form-stack">
        {error ? <Message error>{error}</Message> : null}
        <label className="field">Name<input name="label" required maxLength={60} placeholder="Claude on my laptop" autoFocus /><small>Shows in history next to every change this agent makes, for example &ldquo;Ravi via Claude on my laptop&rdquo;.</small></label>
        <div className="dialog-actions"><Button type="button" variant="quiet" onClick={close} disabled={busy}>Cancel</Button><Button type="submit" variant="primary" busy={busy}><Bot size={16} />Create key</Button></div>
      </form>}
    </Dialog>
    <Dialog open={Boolean(confirm)} onClose={() => !busy && setConfirm(null)} title="Revoke this key?">
      {confirm ? <div className="form-stack">
        {error ? <Message error>{error}</Message> : null}
        <p className="dialog-description">&ldquo;{confirm.label}&rdquo;{confirm.mine ? "" : ` (${confirm.owner})`} stops working at once. Any agent using it loses access to Dev Hub until it gets a new key.</p>
        <div className="dialog-actions"><Button variant="quiet" onClick={() => setConfirm(null)} disabled={busy}>Cancel</Button><Button variant="danger" busy={busy} onClick={() => revoke(confirm)}>Revoke key</Button></div>
      </div> : null}
    </Dialog>
  </>;
}
