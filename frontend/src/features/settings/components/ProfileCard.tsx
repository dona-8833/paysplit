import { useRef, useState, type ChangeEvent } from "react"

import { CopyButton } from "@/components/common/CopyButton"
import { useMe } from "@/features/auth/hooks"
import { useProfile as useServerProfile } from "@/features/onboarding/hooks"
import { Avatar } from "@/components/common/Avatar"
import { describeError } from "@/features/auth/errors"
import { useAvatar, useRemoveAvatar, useSaveAvatar } from "@/features/profile-photo/hooks"
import { MAX_SOURCE_BYTES, squarePhoto } from "@/features/profile-photo/resize"
import { useProfile } from "@/lib/profile"
import { toast } from "@/lib/toast"
import { accountId, formatMemberSince } from "../profile-form"

/**
 * Photo, name, tier and account id, with photo upload and removal (Figma profile card). New accounts
 * show a placeholder until a photo is added. The tier is still kept on this device.
 */
export function ProfileCard() {
  const profile = useProfile()
  const me = useMe().data
  const details = useServerProfile().data
  const name = [details?.first_name ?? me?.first_name, details?.last_name ?? me?.last_name].filter(Boolean).join(" ")
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string>()
  const photo = useAvatar()
  const save = useSaveAvatar()
  const remove = useRemoveAvatar()
  const busy = save.isPending || remove.isPending

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    if (!file.type.startsWith("image/")) return setError("Choose an image file")
    if (file.size > MAX_SOURCE_BYTES) return setError("Choose an image under 10 MB")
    setError(undefined)
    let image: string
    try {
      image = await squarePhoto(file)
    } catch {
      return setError("We couldn't read that image. Try a JPG or PNG.")
    }
    save.mutate(image, {
      onSuccess: () => toast({ tone: "info", message: "Profile photo updated." }),
      onError: (failure) => setError(`We couldn't save your photo. ${describeError(failure)}`),
    })
  }

  function removePhoto() {
    setError(undefined)
    remove.mutate(undefined, {
      onSuccess: () => toast({ tone: "info", message: "Profile photo removed." }),
      onError: (failure) => setError(`We couldn't remove your photo. ${describeError(failure)}`),
    })
  }

  return (
    <section
      aria-label="Profile"
      className="rounded-[24px] bg-[linear-gradient(180deg,#eaf6ff_0%,rgb(234_246_255/0%)_100%)] px-5 pt-5 pb-[22px]"
    >
      <div className="flex items-center gap-5">
        <Avatar size={80} className="ring-4 ring-[#fff]" />
        <div className="flex min-w-0 flex-col gap-[3px]">
          <h2 className="truncate text-[22px] leading-[28px] text-[#000] min-[360px]:text-[28px] min-[360px]:leading-[34px]">
            {name || <span className="inline-block h-7 w-40 animate-pulse rounded bg-[#e9ecef]" aria-label="Loading name" />}
          </h2>
          <p className="text-sm leading-5 text-[#888]">{profile.tier}</p>
        </div>
      </div>

      <hr className="mt-5 border-t border-[rgb(51_167_245/10%)]" />

      <dl className="mt-[18px] flex flex-col gap-[13px] text-base leading-5">
        {me && (
          <div className="flex items-center justify-between gap-3">
            <dt className="shrink-0 text-sm text-[#888]">Account ID:</dt>
            <dd className="flex min-w-0 items-center gap-2 text-[#000]">
              <span className="truncate">{accountId(me.id)}</span>
              <CopyButton value={accountId(me.id)} label="account ID" icon="/images/destinations/copy.svg" />
            </dd>
          </div>
        )}
        {me?.created_at && (
          <div className="flex items-center justify-between gap-3">
            <dt className="text-sm text-[#888]">Member since:</dt>
            <dd className="text-[#000]">{formatMemberSince(me.created_at)}</dd>
          </div>
        )}
      </dl>

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => void choosePhoto(event)}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="mt-5 flex h-[60px] w-full items-center justify-center rounded-[12px] border border-blue-500 text-base leading-6 text-blue-500 transition-colors hover:bg-[#eaf6ff] disabled:opacity-60"
      >
        {save.isPending ? "Saving photo…" : photo.url ? "Change profile photo" : "Add profile photo"}
      </button>
      {photo.url && (
        <button
          type="button"
          disabled={busy}
          onClick={removePhoto}
          className="mx-auto mt-3 block text-sm leading-5 font-medium text-[#d92d20] hover:underline disabled:opacity-60"
        >
          {remove.isPending ? "Removing…" : "Remove photo"}
        </button>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm leading-5 text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
