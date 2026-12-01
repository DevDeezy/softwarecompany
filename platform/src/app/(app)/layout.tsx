import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { ShellFallback } from "@/components/shell/fallback";

// The shell waits for the mock session in the browser, so navigations into
// these pages are allowed to paint after that client check.
export const instant = false;

export default function ApplicationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
