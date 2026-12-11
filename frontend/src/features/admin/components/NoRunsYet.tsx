import { Link } from "react-router"

import { Button } from "@/components/ui/button"

import { newPayinPath } from "../lib/paths"
import { IfPermitted } from "./IfPermitted"

/** PRD 10.7 empty state. */
export function NoRunsYet({ message = "No admin test runs yet" }: { message?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-4">
      <p className="text-base font-medium text-[#171918]">{message}</p>
      <IfPermitted permission="payins_create">
        <Button asChild variant="brand" className="h-10 rounded-[12px] px-4">
          <Link to={newPayinPath()}>Start a pay-in</Link>
        </Button>
      </IfPermitted>
    </div>
  )
}
