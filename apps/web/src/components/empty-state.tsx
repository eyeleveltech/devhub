import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

// No "use client": server-rendered pages pass an icon component, and a function cannot cross into a client module.
/** What a list or page shows when it has nothing in it yet: an icon, a heading, what to do next and, optionally, the action that does it. */
export function EmptyState({ icon: Icon, title, action, children }: { icon: LucideIcon; title: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return <div className="panel empty"><div className="empty-icon"><Icon size={24} strokeWidth={1.5} aria-hidden="true" /></div><h2>{title}</h2>{children !== undefined ? <p>{children}</p> : null}{action}</div>;
}
