import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { ShellFallback } from "@/components/shell/fallback";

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
