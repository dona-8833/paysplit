import { errorReference } from "@/lib/errors"

/** "Reference: <request id>" under a server failure, so support can find the request. */
export function ErrorReference({ error }: { error: unknown }) {
  const reference = errorReference(error)
  if (!reference) return null
  return <p className="text-xs leading-4 text-[#555653]">{reference}</p>
}
