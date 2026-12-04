// Every page renders on the server per request; show a slim bar while the next one streams in.
export default function Loading() {
  return <div className="route-progress" role="progressbar" aria-label="Loading page" />;
}
