"use client";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) { return <div className="page-error"><h1>The workspace could not load.</h1><p>Your saved data has not been reset. Retry, or check that the local database location is available.</p><button className="button" onClick={reset}>Try again</button></div>; }
