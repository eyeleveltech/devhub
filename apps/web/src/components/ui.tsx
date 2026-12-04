"use client";

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { X, LoaderCircle } from "lucide-react";

export function Button({ variant = "secondary", busy, className = "", children, disabled, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "quiet" | "danger"; busy?: boolean }) {
  return <button {...props} disabled={disabled || busy} className={`button ${variant} ${className}`} aria-busy={busy || undefined}>{busy ? <LoaderCircle size={16} className="spinner" aria-hidden="true" /> : null}{children}</button>;
}
export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: string }) {
  return <span className={`status ${tone}`}><span aria-hidden="true" />{children}</span>;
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
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} onClose={onClose} onCancel={(event) => { event.preventDefault(); onClose(); }} aria-label={title}><div className="dialog-heading"><h2>{title}</h2><Button variant="quiet" onClick={onClose} aria-label="Close dialog"><X size={19} /></Button></div>{children}</dialog>;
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
