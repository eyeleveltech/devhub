import { redirect } from "next/navigation";
import { authConfigured, authenticationRequired, requireViewer } from "@/lib/access";

export const metadata = { title: "Sign in" };

const SIGN_IN_ERRORS: Record<string, string> = {
  session: "Your session ended. Sign in again to continue where you left off.",
  cancelled: "Sign-in was cancelled on GitHub. Start again when you are ready.",
  expired: "That sign-in link expired or was opened in a different browser. Start again from this page.",
  "not-granted": "Your GitHub account is not connected to this workspace yet. Ask your Lead to add your GitHub username in Settings.",
  github: "GitHub could not be reached or did not confirm your identity. Try again in a moment.",
  busy: "Too many sign-ins are in progress. Wait a minute, then try again.",
  unavailable: "Sign-in is temporarily unavailable. Try again, or ask the workspace operator to check the server log.",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const required = authenticationRequired();
  if (required) {
    const signedIn = await requireViewer().then(() => true, () => false);
    if (signedIn) redirect("/");
  }
  const { error } = await searchParams;
  const message = typeof error === "string" && Object.hasOwn(SIGN_IN_ERRORS, error) ? SIGN_IN_ERRORS[error] : null;
  const configured = authConfigured();
  return <main className="panel panel-pad form-stack" style={{ maxWidth: 480, margin: "10vh auto" }}>
    <p className="eyebrow">Dev Hub · Team workspace</p>
    <h1>Continue with GitHub</h1>
    <p>Use the GitHub account your Lead connected to your team member record. You see only the projects you have been granted.</p>
    {message ? <div className="message error" role="alert">{message}</div> : null}
    {configured
      ? <a className="button primary" href="/api/auth/github">Sign in with GitHub</a>
      : <div className="message">GitHub sign-in is awaiting server configuration. The operator must set <code>GITHUB_CLIENT_ID</code>, <code>GITHUB_CLIENT_SECRET</code> and <code>DEV_HUB_APP_ORIGIN</code>, then restart.</div>}
    {!required ? <a className="text-link" href="/">Continue to the trusted local workspace</a> : null}
  </main>;
}
