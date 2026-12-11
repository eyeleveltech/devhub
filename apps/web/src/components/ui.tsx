"use client";

import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { X, LoaderCircle, TriangleAlert } from "lucide-react";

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
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const isControl = (el: EventTarget | null): el is Control => el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
const controlValue = (el: Control) => el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio") ? String(el.checked) : el instanceof HTMLSelectElement && el.multiple ? Array.from(el.selectedOptions, (o) => o.value).join("\u0000") : el.value;

/**
 * A modal dialog or slide-in sheet. If someone has changed a field and closes it with the close button, Escape or a click
 * outside the sheet, it asks before throwing the changes away. Each field's value is recorded when it is first touched;
 * submitting a form counts as saving its fields. Pass guard={false} for a dialog whose fields hold nothing worth keeping.
 */
export function Dialog({ open, onClose, title, children, variant = "modal", guard = true }: { open: boolean; onClose: () => void; title: string; children: ReactNode; variant?: "modal" | "sheet"; guard?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const baseline = useRef(new Map<Control, string>());
  const [confirming, setConfirming] = useState(false);
  // Listen before the first showModal(): it focuses the first field synchronously.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const seen = baseline.current;
    const onFocus = (event: FocusEvent) => { if (isControl(event.target) && !seen.has(event.target)) seen.set(event.target, controlValue(event.target)); };
    // Safari does not focus a checkbox or radio on click, so its first change is the only signal: record the state before it.
    const onChange = (event: Event) => { const el = event.target; if (isControl(el) && !seen.has(el) && el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) seen.set(el, String(!el.checked)); };
    const onSubmit = (event: SubmitEvent) => { if (event.target instanceof HTMLFormElement) for (const el of Array.from(event.target.elements)) if (isControl(el)) seen.set(el, controlValue(el)); };
    dialog.addEventListener("focusin", onFocus);
    dialog.addEventListener("change", onChange, true);
    dialog.addEventListener("submit", onSubmit, true);
    return () => { dialog.removeEventListener("focusin", onFocus); dialog.removeEventListener("change", onChange, true); dialog.removeEventListener("submit", onSubmit, true); };
  }, []);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) { baseline.current.clear(); dialog.showModal(); }
    if (!open && dialog.open) dialog.close();
    if (!open) setConfirming(false);
  }, [open]);
  const changed = () => Array.from(baseline.current).find(([el, value]) => el.isConnected && controlValue(el) !== value)?.[0];
  const requestClose = () => { if (guard && changed()) setConfirming(true); else onClose(); };
  const keepEditing = () => { setConfirming(false); changed()?.focus(); };
  const discard = () => { setConfirming(false); baseline.current.clear(); onClose(); };
  return <dialog ref={ref} className={variant === "sheet" ? "sheet" : undefined} onClose={onClose} onMouseDown={(event) => { const r = event.currentTarget.getBoundingClientRect(); if (variant === "sheet" && event.target === event.currentTarget && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) requestClose(); }} onCancel={(event) => { event.preventDefault(); if (confirming) keepEditing(); else requestClose(); }} aria-label={title}><div className="dialog-heading"><h2>{title}</h2><Button variant="quiet" onClick={requestClose} aria-label="Close dialog"><X size={19} /></Button></div>{confirming ? <div className="notice dialog-guard" role="alert"><TriangleAlert size={18} aria-hidden="true" /><div><strong>Discard your changes?</strong>What you changed here has not been saved.<div className="row mt-3"><Button size="sm" autoFocus onClick={keepEditing}>Keep editing</Button><Button size="sm" variant="danger" onClick={discard}>Discard changes</Button></div></div></div> : null}{children}</dialog>;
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
