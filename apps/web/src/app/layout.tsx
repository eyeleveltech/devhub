import { requireViewer } from "@/lib/access";
import { AppError } from "@/lib/workflow";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { AppShell } from "@/components/app-shell";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Dev Hub — Plan, build, verify", template: "%s · Dev Hub" }, description: "Project planning, milestones and evidence-based developer delivery." };
export const dynamic = "force-dynamic";
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  let viewer; try { viewer = await requireViewer(); } catch(error) { if (!(error instanceof AppError && error.status === 401)) throw error; }
  const theme = `try{var t=localStorage.getItem('dev-hub-theme');document.documentElement.dataset.theme=(t==='light'||t==='dark')?t:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch{}`;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <html lang="en" data-theme="dark" suppressHydrationWarning><head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: theme }} /></head><body>{viewer ? <AppShell identity={{login:viewer.login,role:viewer.role,memberId:viewer.memberId}}>{children}</AppShell> : children}</body></html>;
}
