import { Button } from "@/components/ui/button"

type FormActionsProps = {
  /** "Wallet" or "Beneficiary", for the button labels. */
  noun: string
  /** Editing shows Cancel / Save Changes; creating shows Save and Save-and-create-rule. */
  editing: boolean
  pending: boolean
  onCancel: () => void
}

/** Footer buttons of the wallet and beneficiary forms. */
export function FormActions({ noun, editing, pending, onCancel }: FormActionsProps) {
  if (editing) {
    return (
      <>
        <Button type="button" variant="light-outline" size="xl" className="sm:flex-1" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="brand" size="xl" className="sm:flex-1" disabled={pending}>
          {pending ? "Saving…" : "Save Changes"}
        </Button>
      </>
    )
  }
  return (
    <>
      <Button type="submit" value="save" variant="light-outline" size="xl" className="sm:flex-1" disabled={pending}>
        Save {noun}
      </Button>
      <Button type="submit" value="rule" variant="brand" size="xl" className="sm:flex-1" disabled={pending}>
        Save {noun} and Create Split Rule
      </Button>
    </>
  )
}
