import Link from "next/link";
export default function NotFound() { return <div className="page-error"><h1>That bug is not here.</h1><p>The link may be wrong, or the bug belongs to a project that is not shared with you.</p><Link className="button" href="/bugs">Return to bugs</Link></div>; }
