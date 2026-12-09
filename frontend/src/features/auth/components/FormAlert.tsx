type FormAlertProps = { id?: string; message: string | null }

/** Form-level error (rate limiting, network trouble), announced when it appears. */
export function FormAlert({ id, message }: FormAlertProps) {
  return (
    <p id={id} role="alert" className="w-full text-sm leading-5 text-destructive empty:hidden">
      {message}
    </p>
  )
}
