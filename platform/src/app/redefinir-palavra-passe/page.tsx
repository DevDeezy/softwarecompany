import type { Metadata } from "next"
import { Suspense } from "react"
import { ResetPasswordForm } from "@/components/reset-password-form"
import { ShellFallback } from "@/components/shell/fallback"

export const metadata: Metadata = {
  title: "Redefinir palavra-passe",
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ResetPasswordForm />
    </Suspense>
  )
}
