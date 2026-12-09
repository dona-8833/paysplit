import { useId, useRef, useState, type ComponentProps, type DragEvent, type FormEvent, type ReactNode } from "react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { fieldBoxClass } from "@/components/ui/select-field"


type StepCardProps = {
  title: string
  description: ReactNode
  submitLabel: string
  submitDisabled?: boolean
  onSubmit: () => void
  children: ReactNode
}

/** White content card of a KYC step: heading, form body, primary action pinned to the bottom. */
export function StepCard({ title, description, submitLabel, submitDisabled, onSubmit, children }: StepCardProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="flex min-h-[690px] w-full flex-col justify-between gap-10 overflow-clip rounded-[20px] border border-[#e4e4e4] bg-[#fff] p-6 md:p-[70px]"
    >
      <div className="flex w-full flex-col gap-[43px]">
        <div className="flex flex-col gap-1">
          <h2 className="text-[28px] font-medium text-[#171918]">{title}</h2>
          <p className="text-lg leading-[25px] text-ink-600">{description}</p>
        </div>
        <div className="flex w-full flex-col gap-6">{children}</div>
      </div>
      <Button type="submit" variant="brand" size="xl" disabled={submitDisabled}>
        {submitLabel}
      </Button>
    </form>
  )
}

function FieldLabel({ htmlFor, children }: { htmlFor?: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="text-sm leading-5 font-medium whitespace-nowrap text-ink-700">
      {children}
    </label>
  )
}

type PhoneFieldProps = {
  label: string
  dialCode: string
  dialCodes: readonly string[]
  onDialCodeChange: (dialCode: string) => void
  error?: string
} & Omit<ComponentProps<"input">, "id">

export function PhoneField({ label, dialCode, dialCodes, onDialCodeChange, error, ...props }: PhoneFieldProps) {
  const id = useId()
  return (
    <div className="flex w-full flex-col gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className={cn(fieldBoxClass, "gap-2", error && "border-destructive")}>
        <div className="relative flex h-full shrink-0 items-center border-r border-ink-300 px-3">
          <select
            aria-label="Country code"
            value={dialCode}
            onChange={(event) => onDialCodeChange(event.target.value)}
            className="h-full w-[67px] cursor-pointer appearance-none bg-transparent pr-5 text-base leading-6 text-ink-500 outline-none"
          >
            {dialCodes.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
          <img
            src="/images/app/arrow-down-20.svg"
            alt=""
            width={20}
            height={20}
            className="pointer-events-none absolute right-3 block size-5"
          />
        </div>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          aria-invalid={error ? true : undefined}
          className="h-full min-w-0 flex-1 bg-transparent pr-[14px] text-base leading-6 text-ink-900 outline-none placeholder:text-ink-500"
          {...props}
        />
      </div>
      {error && <p className="text-sm leading-5 text-destructive">{error}</p>}
    </div>
  )
}

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024
const ACCEPTED_TYPES = ["image/png", "image/jpeg"]

type FileDropzoneProps = {
  label: string
  file: File | null
  onChange: (file: File | null) => void
}

/** Click-or-drop image upload, PNG/JPG up to 2MB (Figma "_File upload base"). */
export function FileDropzone({ label, file, onChange }: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string>()
  const [dragging, setDragging] = useState(false)

  function accept(candidate: File | undefined) {
    if (!candidate) return
    if (!ACCEPTED_TYPES.includes(candidate.type)) return setError("Upload a PNG or JPG image.")
    if (candidate.size > MAX_UPLOAD_BYTES) return setError("That file is larger than 2MB.")
    setError(undefined)
    onChange(candidate)
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    accept(event.dataTransfer.files[0])
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "flex w-full flex-col items-center rounded-[12px] border bg-[#fff] px-6 py-4 transition-colors",
          dragging ? "border-blue-500 bg-blue-50" : "border-ink-200",
        )}
      >
        <div className="flex w-full flex-col items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-[28px] border-6 border-[#f9fafb] bg-[#f2f4f7]">
            <img src="/images/kyc/upload-cloud.svg" alt="" width={20} height={20} className="block size-5" />
          </span>
          <div className="flex w-full flex-col items-center gap-1 text-center">
            <p className="text-sm leading-5 text-ink-600">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="font-semibold text-[#202d62] hover:underline"
              >
                {file ? "Replace file" : "Click to upload"}
              </button>{" "}
              or drag and drop
            </p>
            <p className="text-xs leading-[18px] text-ink-600" aria-live="polite">
              {file ? `${file.name} · ${(file.size / 1024).toFixed(0)} KB` : "PNG, JPG (up to 2MB)"}
            </p>
          </div>
        </div>
        <input
          ref={inputRef}
          type="file"
          aria-label={label}
          accept={ACCEPTED_TYPES.join(",")}
          className="sr-only"
          onChange={(event) => accept(event.target.files?.[0])}
        />
      </div>
      {error && <p className="text-sm leading-5 text-destructive">{error}</p>}
    </div>
  )
}
