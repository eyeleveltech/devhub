/** The Dev Hub mark: a hub with four spokes, drawn to sit inside the gradient tile. */
export function HubMark({ size = 12 }: { size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.5v5.3M12 16.2v5.3M2.5 12h5.3M16.2 12h5.3" /></svg>;
}
