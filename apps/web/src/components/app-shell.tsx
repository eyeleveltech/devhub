"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LayoutDashboard, FolderKanban, ListTodo, GitPullRequest, Users, Settings2, Plus, Sun, Moon, Menu, X, Layers, GitBranch } from "lucide-react";

const navigation = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/my-work", label: "My Work", icon: ListTodo },
  { href: "/reviews", label: "Reviews", icon: GitPullRequest },
  { href: "/repositories", label: "Repositories", icon: GitBranch },
];
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname(); const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const pointer = () => { document.documentElement.dataset.input = "pointer"; };
    const keyboard = () => { document.documentElement.dataset.input = "keyboard"; };
    window.addEventListener("pointerdown", pointer, { passive: true }); window.addEventListener("keydown", keyboard);
    return () => { window.removeEventListener("pointerdown", pointer); window.removeEventListener("keydown", keyboard); };
  }, []);
  function toggleTheme() {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("dev-hub-theme", theme); } catch { /* Theme remains active for this visit. */ }
  }
  const title = pathname === "/planner" ? "Plan a project" : navigation.find((n) => n.href === pathname)?.label ?? (pathname.startsWith("/projects/") ? "Project workspace" : pathname === "/team" ? "Team capacity" : "Workspace settings");
  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <aside className={`app-sidebar ${menuOpen ? "is-open" : ""}`}>
      <Link href="/" className="wordmark" onClick={() => setMenuOpen(false)}><span className="brand-symbol"><Layers size={19} strokeWidth={1.6} /></span>Dev Hub<span className="alpha-tag">α</span></Link>
      <div className="workspace-name"><span className="workspace-monogram">E</span><div>Development<span>Local workspace</span></div></div>
      <Link href="/planner" className="button primary new-project" onClick={() => setMenuOpen(false)}><Plus size={16} />Plan project</Link>
      <div className="nav-caption">Workspace</div>
      <nav aria-label="Workspace navigation">{navigation.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={() => setMenuOpen(false)} className={`nav-link ${pathname === href || href === "/projects" && pathname.startsWith("/projects/") ? "active" : ""}`} aria-current={pathname === href ? "page" : undefined}><Icon size={18} strokeWidth={1.7} />{label}</Link>)}</nav>
      <div className="sidebar-bottom"><nav aria-label="Management"><Link href="/team" className={`nav-link ${pathname === "/team" ? "active" : ""}`} onClick={() => setMenuOpen(false)}><Users size={18} />Team & capacity</Link><Link href="/settings" className={`nav-link ${pathname === "/settings" ? "active" : ""}`} onClick={() => setMenuOpen(false)}><Settings2 size={18} />Settings</Link></nav><div className="local-profile"><span className="avatar">L</span><div>Local lead<span>Planning & review</span></div><button className="icon-button" onClick={toggleTheme} aria-label="Toggle light or dark theme"><Sun className="theme-sun" size={17} /><Moon className="theme-moon" size={17} /></button></div></div>
    </aside>
    <div className="app-main"><header className="app-topbar"><div className="topbar-location"><button className="icon-button mobile-menu" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={19} /> : <Menu size={19} />}</button><span className="topbar-workspace">Dev Hub</span><span className="crumb-slash">/</span><span>{title}</span></div><div className="local-indicator"><span />Local alpha</div></header><main id="main-content" className="page-content">{children}</main></div>
  </div>;
}
