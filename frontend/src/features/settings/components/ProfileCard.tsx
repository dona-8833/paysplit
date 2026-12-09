import { useRef, useState, type ChangeEvent } from "react"

import { CopyButton } from "@/components/common/CopyButton"
import { fullName, updateProfile, useProfile } from "@/lib/profile"
import { formatMemberSince } from "../profile-form"

const MAX_PHOTO_BYTES = 5 * 1024 * 1024

/** Photo, name, tier and account id, with a photo upload (Figma profile card). */
export function ProfileCard() {
  const profile = useProfile()
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string>()

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    if (!file.type.startsWith("image/")) return setError("Choose an image file")
    if (file.size > MAX_PHOTO_BYTES) return setError("Choose an image under 5 MB")
    setError(undefined)
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === "string" && updateProfile({ avatarUrl: reader.result })
    reader.readAsDataURL(file)
  }

  return (
    <section
      aria-label="Profile"
      className="rounded-[24px] bg-[linear-gradient(180deg,#eaf6ff_0%,rgb(234_246_255/0%)_100%)] px-5 pt-5 pb-[22px]"
    >
      <div className="flex items-center gap-5">
        <img
          src={profile.avatarUrl}
          alt=""
          width={80}
          height={80}
          className="block size-20 shrink-0 rounded-full object-cover ring-4 ring-[#fff]"
        />
        <div className="flex min-w-0 flex-col gap-[3px]">
          <h2 className="truncate text-[28px] leading-[34px] text-[#000]">{fullName(profile)}</h2>
          <p className="text-sm leading-5 text-[#888]">{profile.tier}</p>
        </div>
      </div>

      <hr className="mt-5 border-t border-[rgb(51_167_245/10%)]" />

      <dl className="mt-[18px] flex flex-col gap-[13px] text-base leading-5">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-sm text-[#888]">Account ID:</dt>
          <dd className="flex items-center gap-2 text-[#000]">
            {profile.accountId}
            <CopyButton value={profile.accountId} label="account ID" icon="/images/destinations/copy.svg" />
          </dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="text-sm text-[#888]">Member since:</dt>
          <dd className="text-[#000]">{formatMemberSince(profile.memberSince)}</dd>
        </div>
      </dl>

      <input ref={inputRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={choosePhoto} />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="mt-5 flex h-[60px] w-full items-center justify-center rounded-[12px] border border-blue-500 text-base leading-6 text-blue-500 transition-colors hover:bg-[#eaf6ff]"
      >
        Change profile photo
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm leading-5 text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
