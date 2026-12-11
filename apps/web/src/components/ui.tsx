"use client";

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { X, LoaderCircle, type LucideIcon } from "lucide-react";

export function Button({ variant = "secondary", size = "md", busy, className = "", children, disabled, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "quiet" | "danger"; size?: "md" | "sm"; busy?: boolean }) {
  return <button {...props} disabled={disabled || busy} className={["button", variant, size === "sm" ? "button-small" : "", className].filter(Boolean).join(" ")} aria-busy={busy || undefined}>{busy ? <LoaderCircle size={16} className="spinner" aria-hidden="true" /> : null}{children}</button>;
}
export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}><span aria-hidden="true" />{children}</span>;
}
/** A labelled form control. The label wraps the control, so clicking the label focuses it; the hint sits underneath. */
export function Field({ label, hint, className, children }: { label: ReactNode; hint?: ReactNode; className?: string; children: ReactNode }) {
  return <label className={className ? `field ${className}` : "field"}>{label}{children}{hint !== undefined ? <small>{hint}</small> : null}</label>;
}
/** What a list or page shows when it has nothing in it yet: an icon, a heading, what to do next and, optionally, the action that does it. */
export function EmptyState({ icon: Icon, title, action, children }: { icon: LucideIcon; title: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return <div className="panel empty"><div className="empty-icon"><Icon size={24} strokeWidth={1.5} aria-hidden="true" /></div><h2>{title}</h2>{children !== undefined ? <p>{children}</p> : null}{action}</div>;
}
export function Message({ children, error = false }: { children: ReactNode; error?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // Errors often appear far from the button that caused them (top of a long page or dialog): bring them into view.
  useEffect(() => {
    if (!error || !ref.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    ref.current.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [error, children]);
  return <div ref={ref} className={`message ${error ? "error" : ""}`} role={error ? "alert" : "status"}>{children}</div>;
}
/** A task's state as a shape as well as a colour, so it reads without colour: ring, half, three quarters, filled; dashed when blocked, a clock when late. */
export function StatusIcon({ status, blocked = false, late = false, size = 14 }: { status: "ready" | "in_progress" | "in_review" | "done"; blocked?: boolean; late?: boolean; size?: number }) {
  const state = status === "done" ? "done" : blocked ? "blocked" : late ? "late" : status;
  const label = { done: "Done", blocked: "Blocked", late: "Late", ready: "Ready", in_progress: "In progress", in_review: "In review" }[state];
  return <svg className={`status-icon ${state}`} width={size} height={size} viewBox="0 0 14 14" role="img" aria-label={label}>
    {state === "done" ? <><circle cx="7" cy="7" r="6" className="fill" /><path d="M4.4 7.2 6.2 9l3.4-3.6" className="tick" /></>
      : state === "blocked" ? <circle cx="7" cy="7" r="5.5" className="ring" strokeDasharray="2.2 1.9" />
      : state === "late" ? <><circle cx="7" cy="7" r="5.5" className="ring" /><path d="M7 4.3V7l1.7 1.1" className="hand" /></>
      : <><circle cx="7" cy="7" r="5.5" className="ring" />{state === "in_progress" ? <path d="M7 3.2a3.8 3.8 0 0 1 0 7.6Z" className="fill" /> : state === "in_review" ? <path d="M7 7V3.2A3.8 3.8 0 1 1 3.2 7Z" className="fill" /> : null}</>}
  </svg>;
}
export function Dialog({ open, onClose, title, children, variant = "modal" }: { open: boolean; onClose: () => void; title: string; children: ReactNode; variant?: "modal" | "sheet" }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} className={variant === "sheet" ? "sheet" : undefined} onClose={onClose} onMouseDown={(event) => { const r = event.currentTarget.getBoundingClientRect(); if (variant === "sheet" && event.target === event.currentTarget && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) onClose(); }} onCancel={(event) => { event.preventDefault(); onClose(); }} aria-label={title}><div className="dialog-heading"><h2>{title}</h2><Button variant="quiet" onClick={onClose} aria-label="Close dialog"><X size={19} /></Button></div>{children}</dialog>;
}
export async function mutate<T>(url: string, body: unknown, method = "POST"): Promise<T> {
  let response: Response;
  try { response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
  catch { throw new Error("The Dev Hub server could not be reached. Check your connection, then refresh before retrying."); }
  if (response.status === 401) { window.location.assign("/login?error=session"); throw new Error("Your session ended. Sign in again to continue."); }
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error || (response.status === 429 ? "Too many requests. Wait a moment and try again." : "The change could not be saved. Your existing data is unchanged."));
  return data as T;
}
