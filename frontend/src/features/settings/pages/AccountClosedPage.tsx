import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { AuthLayout } from "@/components/layout/AuthLayout"
import { SUPPORT_EMAIL } from "@/config/constants"

/** Public page shown once an account has closed (the session is already gone). */
export function AccountClosedPage() {
  return (
    <AuthLayout>
      <h1 className="text-xl leading-7 font-medium text-ink-900">Your account is closed</h1>
      <p className="text-sm leading-5 text-ink-600">
        You&apos;ve been signed out. We keep some records for as long as the law requires, and then delete them.
      </p>
      <p className="text-sm leading-5 text-ink-600">
        Questions? Email{" "}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-blue-500 underline">
          {SUPPORT_EMAIL}
        </a>
        .
      </p>
      <Button asChild variant="light-outline" className="self-start">
        <Link to="/">Back to PaySplit</Link>
      </Button>
    </AuthLayout>
  )
}
