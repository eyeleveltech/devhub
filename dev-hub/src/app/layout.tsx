import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Dev Hub — Plan, build, verify", template: "%s · Dev Hub" }, description: "Project planning, milestones and evidence-based developer delivery." };
export const dynamic = "force-dynamic";
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const theme = `try{var t=localStorage.getItem('dev-hub-theme');document.documentElement.dataset.theme=(t==='light'||t==='dark')?t:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch{}`;
  return <html lang="en" data-theme="dark" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: theme }} /></head><body><AppShell>{children}</AppShell></body></html>;
}
