import { Button } from "@/components/ui/button"

type FormActionsProps = {
  /** Editing shows Cancel / Save Changes; creating shows the design's Save / Create Rule. */
  editing: boolean
  onCancel: () => void
}

/**
 * Footer buttons of the wallet and beneficiary forms. When creating, both submit:
 * the submitter's value ("save" or "rule") says whether to go on to set up a split rule.
 */
export function FormActions({ editing, onCancel }: FormActionsProps) {
  if (editing) {
    return (
      <>
        <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="brand" size="xl" className="sm:flex-1">
          Save Changes
        </Button>
      </>
    )
  }
  return (
    <>
      <Button type="submit" value="save" variant="light-outline" size="xl" className="sm:flex-1">
        Save
      </Button>
      <Button type="submit" value="rule" variant="brand" size="xl" className="sm:flex-1">
        Create Rule
      </Button>
    </>
  )
}
