"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LayoutDashboard, FolderKanban, ListTodo, GitPullRequest, Users, Settings2, Plus, Sun, Moon, Menu, X, Layers, GitBranch, Gauge, Bug, Bot } from "lucide-react";

const navigation = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/my-work", label: "My Work", icon: ListTodo },
  { href: "/workload", label: "Workload", icon: Gauge },
  { href: "/reviews", label: "Reviews", icon: GitPullRequest },
  { href: "/bugs", label: "Bugs", icon: Bug },
  { href: "/repositories", label: "Repositories", icon: GitBranch },
  { href: "/agents", label: "Agents", icon: Bot },
];
export function AppShell({ children, identity }: { children: ReactNode; identity?: {login: string; role: "lead" | "developer"; memberId: string | null} }) {
  const pathname = usePathname(); const [menuOpen, setMenuOpen] = useState(false); const signedIn = Boolean(identity?.memberId);
  useEffect(() => {
    const pointer = () => { document.documentElement.dataset.input = "pointer"; };
    const keyboard = () => { document.documentElement.dataset.input = "keyboard"; };
    window.addEventListener("pointerdown", pointer, { passive: true }); window.addEventListener("keydown", keyboard);
    return () => { window.removeEventListener("pointerdown", pointer); window.removeEventListener("keydown", keyboard); };
  }, []);
  const sidebar = useRef<HTMLElement>(null); const menuButton = useRef<HTMLButtonElement>(null);
  // Mobile drawer: move focus in on open, close on Escape, and return focus to the menu button.
  useEffect(() => {
    if (!menuOpen) return;
    [...(sidebar.current?.querySelectorAll<HTMLElement>("a, button") ?? [])].find((el) => el.offsetParent !== null)?.focus(); // the wordmark is hidden on mobile
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setMenuOpen(false); menuButton.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);
  // The main area scrolls on its own (the sidebar keeps its place), so a new page starts at its top.
  const mainScroll = useRef<HTMLDivElement>(null);
  useEffect(() => { setMenuOpen(false); mainScroll.current?.scrollTo({ top: 0 }); }, [pathname]);
  function toggleTheme() {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("dev-hub-theme", theme); } catch { /* Theme remains active for this visit. */ }
  }
  const title = pathname === "/planner" ? "Plan a project" : navigation.find((n) => n.href === pathname)?.label ?? (pathname.startsWith("/projects/") ? "Project workspace" : pathname.startsWith("/bugs/") ? "Bug" : pathname === "/team" ? "Team & capacity" : pathname === "/settings" ? "Settings" : "Dev Hub");
  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <button type="button" className={`nav-scrim ${menuOpen ? "is-open" : ""}`} aria-hidden="true" tabIndex={-1} onClick={() => { setMenuOpen(false); menuButton.current?.focus(); }} />
    <aside id="app-sidebar" ref={sidebar} className={`app-sidebar ${menuOpen ? "is-open" : ""}`}>
      <Link href="/" className="wordmark" onClick={() => setMenuOpen(false)}><span className="brand-symbol"><Layers size={19} strokeWidth={1.6} /></span>Dev Hub<span className="alpha-tag">α</span></Link>
      <div className="workspace-name"><span className="workspace-monogram">E</span><div>Development<span>{signedIn ? "Team workspace" : "Local workspace"}</span></div></div>
      {identity?.role !== "developer" ? <Link href="/planner" className="button primary new-project" onClick={() => setMenuOpen(false)}><Plus size={16} />Plan project</Link> : null}
      <div className="nav-caption">Workspace</div>
      <nav aria-label="Workspace navigation">{navigation.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={() => setMenuOpen(false)} className={`nav-link ${pathname === href || href !== "/" && pathname.startsWith(`${href}/`) ? "active" : ""}`} aria-current={pathname === href ? "page" : undefined}><Icon size={18} strokeWidth={1.7} />{label}</Link>)}</nav>
      <div className="sidebar-bottom"><nav aria-label="Management"><Link href="/team" className={`nav-link ${pathname === "/team" ? "active" : ""}`} onClick={() => setMenuOpen(false)}><Users size={18} />Team & capacity</Link>{identity?.role !== "developer" ? <Link href="/settings" className={`nav-link ${pathname === "/settings" ? "active" : ""}`} onClick={() => setMenuOpen(false)}><Settings2 size={18} />Settings</Link> : null}</nav>{identity?.memberId ? <button className="button quiet" onClick={async () => { await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => undefined); window.location.assign("/login"); }}>Sign out</button> : null}<div className="local-profile"><span className="avatar" aria-hidden="true">{(identity?.login ?? "L").slice(0, 1).toUpperCase()}</span><div>{identity?.login ?? "Local lead"}<span>{identity?.role === "developer" ? "Developer" : "Lead"}</span></div><button className="icon-button" onClick={toggleTheme} aria-label="Toggle light or dark theme"><Sun className="theme-sun" size={17} /><Moon className="theme-moon" size={17} /></button></div></div>
    </aside>
    <div className="app-main" ref={mainScroll}><header className="app-topbar"><div className="topbar-location"><button ref={menuButton} className="icon-button mobile-menu" aria-controls="app-sidebar" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={19} /> : <Menu size={19} />}</button><span className="topbar-workspace">Dev Hub</span><span className="crumb-slash">/</span><span>{title}</span></div><div className="local-indicator"><span />{signedIn ? "Signed in with GitHub" : "Trusted local mode"}</div></header><main id="main-content" className="page-content">{children}</main></div>
  </div>;
}
