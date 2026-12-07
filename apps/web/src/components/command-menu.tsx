"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent } from "react";
import { ArrowRight, CircleDot, FolderKanban, Moon, Plus, Search } from "lucide-react";
import { allTasks, taskStateNames, type Project } from "@/lib/model";

export type CommandPage = { href: string; label: string; icon: ComponentType<{ size?: number; strokeWidth?: number }> };
type Item = { id: string; group: string; label: string; hint?: string; icon: CommandPage["icon"]; run: () => void };

/**
 * Ctrl+K / ⌘K menu: jump to any page, project or task, or run a common action.
 * It opens instantly with no animation because people reach for it many times a day.
 */
export function CommandMenu({ open, onClose, pages, canLead, onToggleTheme }: { open: boolean; onClose: () => void; pages: CommandPage[]; canLead: boolean; onToggleTheme: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState(""); const [active, setActive] = useState(0);
  const [projects, setProjects] = useState<Project[] | null>(null); const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null); const list = useRef<HTMLUListElement>(null); const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    setQuery(""); setActive(0); input.current?.focus();
    // Projects are read fresh each time the menu opens so new tasks show up without a reload.
    let live = true;
    fetch("/api/projects").then((r) => r.ok ? r.json() : Promise.reject()).then((d: { projects: Project[] }) => { if (live) { setProjects(d.projects); setFailed(false); } }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; returnFocus.current?.focus?.(); };
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const go = (href: string) => () => { onClose(); router.push(href); };
    const result: Item[] = pages.map((p) => ({ id: `page-${p.href}`, group: "Go to", label: p.label, icon: p.icon, run: go(p.href) }));
    if (canLead) result.push({ id: "act-plan", group: "Actions", label: "Plan a new project", icon: Plus, run: go("/planner") });
    result.push({ id: "act-theme", group: "Actions", label: "Switch light or dark theme", icon: Moon, run: () => { onToggleTheme(); onClose(); } });
    for (const p of projects ?? []) result.push({ id: `project-${p.id}`, group: "Projects", label: p.title, hint: p.status === "draft" ? "Draft" : undefined, icon: FolderKanban, run: go(`/projects/${p.id}`) });
    for (const p of projects ?? []) for (const t of allTasks(p.plan)) result.push({ id: `task-${t.id}`, group: "Tasks", label: `${t.key} ${t.title}`, hint: `${taskStateNames[t.status]} · ${p.title}`, icon: CircleDot, run: go(`/projects/${p.id}?task=${t.id}`) });
    return result;
  }, [pages, canLead, projects, router, onClose, onToggleTheme]);

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const match = (i: Item) => words.every((w) => `${i.label} ${i.hint ?? ""}`.toLowerCase().includes(w));
    const found = items.filter(match);
    // With no query, keep the list short: pages, actions, projects, and only the first few open tasks.
    if (!words.length) { let tasks = 0; return found.filter((i) => i.group !== "Tasks" || (!/Done ·/.test(i.hint ?? "") && tasks++ < 5)); }
    return found.slice(0, 40);
  }, [items, query]);

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active]);
  if (!open) return null;

  function onKey(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); const step = event.key === "ArrowDown" ? 1 : -1; setActive((a) => shown.length ? (a + step + shown.length) % shown.length : 0); }
    else if (event.key === "Enter") { event.preventDefault(); shown[active]?.run(); }
    else if (event.key === "Escape") { event.preventDefault(); onClose(); }
    else if (event.key === "Tab") event.preventDefault(); // focus stays in the menu while it is open
  }
  let lastGroup = "";
  return <div className="cmd-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="cmd" role="dialog" aria-modal="true" aria-label="Command menu" onKeyDown={onKey}>
      <div className="cmd-search"><Search size={16} aria-hidden="true" /><input ref={input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search pages, projects and tasks, or run an action" role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={shown[active] ? `cmd-${shown[active].id}` : undefined} aria-autocomplete="list" autoComplete="off" spellCheck={false} /><kbd>Esc</kbd></div>
      <ul className="cmd-list" id="cmd-list" role="listbox" ref={list} aria-label="Results">
        {shown.map((item, index) => {
          const heading = item.group !== lastGroup ? item.group : null; lastGroup = item.group; const Icon = item.icon;
          return <li key={item.id} role="presentation">{heading ? <div className="cmd-group" role="presentation">{heading}</div> : null}
            <div id={`cmd-${item.id}`} role="option" aria-selected={index === active} data-index={index} className={`cmd-item${index === active ? " active" : ""}`} onMouseMove={() => setActive(index)} onClick={item.run}><Icon size={16} strokeWidth={1.7} /><span className="cmd-label">{item.label}</span>{item.hint ? <span className="cmd-hint">{item.hint}</span> : null}{index === active ? <ArrowRight size={14} className="cmd-enter" aria-hidden="true" /> : null}</div></li>;
        })}
        {!shown.length ? <li className="cmd-empty" role="presentation">{projects === null && !failed ? "Loading projects…" : `Nothing matches "${query.trim()}". Try a task key such as DEV-012 or a project name.`}</li> : null}
      </ul>
      {failed ? <p className="cmd-foot">Projects and tasks could not be loaded. Pages and actions still work.</p> : <p className="cmd-foot"><span><kbd>↑</kbd><kbd>↓</kbd> to move</span><span><kbd>Enter</kbd> to open</span></p>}
    </div>
  </div>;
}
