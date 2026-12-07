"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { LayoutDashboard, FolderKanban, ListTodo, GitPullRequest, Users, Settings2, Plus, Sun, Moon, Menu, X, GitBranch, Gauge, Bug, Bot, Search, LogOut } from "lucide-react";
import { CommandMenu, type CommandPage } from "./command-menu";
import { HubMark } from "./hub-mark";

const navigation: CommandPage[] = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/my-work", label: "My Work", icon: ListTodo },
  { href: "/reviews", label: "Reviews", icon: GitPullRequest },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/workload", label: "Workload", icon: Gauge },
  { href: "/bugs", label: "Bugs", icon: Bug },
  { href: "/repositories", label: "Repositories", icon: GitBranch },
  { href: "/agents", label: "Agents", icon: Bot },
];
const management: CommandPage[] = [{ href: "/team", label: "Team & capacity", icon: Users }, { href: "/settings", label: "Settings", icon: Settings2 }];


export function AppShell({ children, identity }: { children: ReactNode; identity?: {login: string; role: "lead" | "developer"; memberId: string | null} }) {
  const pathname = usePathname(); const [menuOpen, setMenuOpen] = useState(false); const [commandOpen, setCommandOpen] = useState(false);
  const signedIn = Boolean(identity?.memberId); const lead = identity?.role !== "developer";
  useEffect(() => {
    const pointer = () => { document.documentElement.dataset.input = "pointer"; };
    const keyboard = (event: KeyboardEvent) => {
      document.documentElement.dataset.input = "keyboard";
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setCommandOpen((open) => !open); }
    };
    window.addEventListener("pointerdown", pointer, { passive: true }); window.addEventListener("keydown", keyboard);
    return () => { window.removeEventListener("pointerdown", pointer); window.removeEventListener("keydown", keyboard); };
  }, []);
  // With no saved choice, follow the computer's light or dark setting live, not only when the page loads.
  useEffect(() => {
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => {
      let saved: string | null = null; try { saved = localStorage.getItem("dev-hub-theme"); } catch { /* storage blocked: follow the system */ }
      if (saved !== "light" && saved !== "dark") document.documentElement.dataset.theme = scheme.matches ? "dark" : "light";
    };
    scheme.addEventListener("change", follow);
    return () => scheme.removeEventListener("change", follow);
  }, []);
  const sidebar = useRef<HTMLElement>(null); const menuButton = useRef<HTMLButtonElement>(null);
  // Mobile drawer: move focus in on open, close on Escape, and return focus to the menu button.
  useEffect(() => {
    if (!menuOpen) return;
    [...(sidebar.current?.querySelectorAll<HTMLElement>("a, button") ?? [])].find((el) => el.offsetParent !== null)?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setMenuOpen(false); menuButton.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);
  // The main area scrolls on its own (the sidebar keeps its place), so a new page starts at its top.
  const mainScroll = useRef<HTMLDivElement>(null);
  useEffect(() => { setMenuOpen(false); mainScroll.current?.scrollTo({ top: 0 }); }, [pathname]);
  const toggleTheme = useCallback(() => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("dev-hub-theme", theme); } catch { /* Theme remains active for this visit. */ }
  }, []);
  const closeCommand = useCallback(() => setCommandOpen(false), []);
  const isActive = (href: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
  const navLink = ({ href, label, icon: Icon }: CommandPage) => <Link key={href} href={href} onClick={() => setMenuOpen(false)} className={`nav-link ${isActive(href) ? "active" : ""}`} aria-current={pathname === href ? "page" : undefined}><Icon size={16} strokeWidth={1.7} />{label}</Link>;
  const title = pathname === "/planner" ? "Plan a project" : [...navigation, ...management].find((n) => n.href === pathname)?.label ?? (pathname.startsWith("/projects/") ? "Project" : pathname.startsWith("/bugs/") ? "Bug" : "Dev Hub");
  const section = pathname.startsWith("/projects/") ? { href: "/projects", label: "Projects" } : pathname.startsWith("/bugs/") ? { href: "/bugs", label: "Bugs" } : null;
  const pages = lead ? [...navigation, ...management] : [...navigation, management[0]];
  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <button type="button" className={`nav-scrim ${menuOpen ? "is-open" : ""}`} aria-hidden="true" tabIndex={-1} onClick={() => { setMenuOpen(false); menuButton.current?.focus(); }} />
    <aside id="app-sidebar" ref={sidebar} className={`app-sidebar ${menuOpen ? "is-open" : ""}`}>
      <div className="sidebar-head">
        <Link href="/" className="wordmark" onClick={() => setMenuOpen(false)}><span className="brand-symbol"><HubMark /></span>Dev Hub</Link>
        {lead ? <Link href="/planner" className="icon-button" aria-label="Plan a project" title="Plan a project" onClick={() => setMenuOpen(false)}><Plus size={16} /></Link> : null}
      </div>
      <button type="button" className="cmdk-trigger" onClick={() => { setMenuOpen(false); setCommandOpen(true); }}><Search size={15} aria-hidden="true" /><span>Search or jump to</span><kbd>Ctrl K</kbd></button>
      <nav aria-label="Workspace navigation">{navigation.map(navLink)}</nav>
      <div className="sidebar-bottom">
        <nav aria-label="Management">{(lead ? management : management.slice(0, 1)).map(navLink)}</nav>
        <div className="local-profile">
          <span className="avatar" aria-hidden="true">{(identity?.login ?? "L").slice(0, 1).toUpperCase()}</span>
          <div>{identity?.login ?? "Local lead"}<span>{identity?.role === "developer" ? "Developer" : "Lead"} · {signedIn ? "GitHub" : "Local mode"}</span></div>
          <button className="icon-button" onClick={toggleTheme} aria-label="Switch light or dark theme" title="Switch theme"><Sun className="theme-sun" size={16} /><Moon className="theme-moon" size={16} /></button>
          {signedIn ? <button className="icon-button" aria-label="Sign out" title="Sign out" onClick={async () => { await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => undefined); window.location.assign("/login"); }}><LogOut size={16} /></button> : null}
        </div>
      </div>
    </aside>
    <div className="app-main" ref={mainScroll}>
      <header className="app-topbar">
        <div className="topbar-location">
          <button ref={menuButton} className="icon-button mobile-menu" aria-controls="app-sidebar" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={18} /> : <Menu size={18} />}</button>
          {section ? <><Link className="topbar-section" href={section.href}>{section.label}</Link><span className="crumb-slash" aria-hidden="true">/</span></> : null}<span className="topbar-title">{title}</span>
        </div>
        <button type="button" className="icon-button topbar-search" aria-label="Search or jump to" onClick={() => setCommandOpen(true)}><Search size={17} /></button>
        <div className="local-indicator"><span />{signedIn ? "Signed in with GitHub" : "Trusted local mode"}</div>
      </header>
      <main id="main-content" className="page-content">{children}</main>
    </div>
    <CommandMenu open={commandOpen} onClose={closeCommand} pages={pages} canLead={lead} onToggleTheme={toggleTheme} />
  </div>;
}
