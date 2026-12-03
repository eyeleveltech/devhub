import Link from "next/link";
export default function NotFound() { return <div className="page-error"><h1>That project is not here.</h1><p>The link may be incorrect or belong to another local workspace.</p><Link className="button" href="/projects">Return to projects</Link></div>; }
