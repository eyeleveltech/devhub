import { redirect } from "next/navigation";
import { FolderLock, ShieldCheck } from "lucide-react";
import { HubMark } from "@/components/hub-mark";
import { authConfigured, authenticationRequired, requireViewer } from "@/lib/access";
import { SignInButton } from "@/components/sign-in-button";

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
  return <main className="signin">
    <div className="signin-column">
      <div className="signin-brand">
        <span className="wordmark"><span className="brand-symbol"><HubMark /></span>Dev Hub</span>
        <span className="signin-descriptor">Developer planning and delivery</span>
      </div>
      <section className="panel signin-card" aria-labelledby="signin-title">
        <h1 id="signin-title">Sign in to your team</h1>
        <p className="signin-lead">Use the GitHub account your Lead added to Dev Hub.</p>
        {message ? <div className="message error" role="alert">{message}</div> : null}
        {configured
          ? <SignInButton />
          : <div className="message">GitHub sign-in is awaiting server configuration. The operator must set <code>GITHUB_CLIENT_ID</code>, <code>GITHUB_CLIENT_SECRET</code> and <code>DEV_HUB_APP_ORIGIN</code>, then restart.</div>}
        <ul className="signin-facts">
          <li><ShieldCheck size={16} strokeWidth={1.8} aria-hidden="true" />Dev Hub asks GitHub only for your profile. It gets no access to your repositories.</li>
          <li><FolderLock size={16} strokeWidth={1.8} aria-hidden="true" />You see only the projects your Lead has shared with you.</li>
        </ul>
      </section>
      {!required
        ? <p className="signin-help"><a className="text-link" href="/">Continue to the trusted local workspace</a></p>
        : error !== "not-granted" ? <p className="signin-help">No access yet? Ask your Lead to connect your GitHub username in Settings.</p> : null}
    </div>
  </main>;
}
