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
  return <div className={`message ${error ? "error" : ""}`} role={error ? "alert" : "status"}>{children}</div>;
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
  catch { throw new Error("The local server could not be reached. Check Projects before retrying a plan generation."); }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "The change could not be saved");
  return data as T;
}
