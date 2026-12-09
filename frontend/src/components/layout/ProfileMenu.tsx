import { useState } from "react"
import { Link, useNavigate } from "react-router"

import { Button } from "@/components/ui/button"
import { CopyButton } from "@/components/common/CopyButton"
import { CornerDialog, CornerDialogClose, CornerDialogTitle } from "@/components/ui/corner-dialog"
import { DEMO_USER } from "@/config/constants"
import { fullName, useProfile } from "@/lib/profile"

function Divider() {
  return <hr className="w-full border-t border-[#e4e4e4]" />
}

type ProfileMenuProps = {
  open: boolean
  onClose: () => void
}

/** Profile dropdown from the header chip, with the sign-out confirmation it leads to. */
export function ProfileMenu({ open, onClose }: ProfileMenuProps) {
  const navigate = useNavigate()
  const [confirmingSignOut, setConfirmingSignOut] = useState(false)
  const { account } = DEMO_USER
  const profile = useProfile()
  const name = fullName(profile)

  function close() {
    setConfirmingSignOut(false)
    onClose()
  }

  if (confirmingSignOut) {
    return (
      <CornerDialog open={open} onClose={close} width={400} className="font-dm-sans">
        <div className="flex flex-col gap-1 px-6 pt-[26px] pb-5">
          <CornerDialogTitle className="text-xl leading-[30px] font-medium text-[#101828]">Sign out of Paysplit?</CornerDialogTitle>
          <p className="text-sm leading-5 text-[#475467]">
            If you sign out You&rsquo;ll need to sign in again to access your account.
          </p>
        </div>
        <Divider />
        <div className="grid grid-cols-2 gap-3 p-6">
          <Button variant="light-outline" size="xl" onClick={() => setConfirmingSignOut(false)}>
            Cancel
          </Button>
          <Button variant="brand" size="xl" onClick={() => navigate("/")}>
            Sign out
          </Button>
        </div>
      </CornerDialog>
    )
  }

  return (
    <CornerDialog open={open} onClose={close} width={400} className="font-dm-sans">
      <div className="flex items-center gap-4 px-6 pt-6 pb-[21px]">
        <img
          src={profile.avatarUrl}
          alt=""
          width={40}
          height={40}
          className="block size-10 shrink-0 rounded-full ring-1 ring-[#e4e4e4]"
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <CornerDialogTitle className="truncate text-xl leading-6 font-semibold text-[#000]">{name}</CornerDialogTitle>
          <p className="text-sm leading-5 text-[#8d8d8d]">{profile.tier}</p>
        </div>
        <CornerDialogClose
          aria-label="Close"
          className="flex rounded-[8px] p-2 transition-colors hover:bg-ink-200/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <img src="/images/auth/x-close.svg" alt="" width={24} height={24} className="block size-6" />
        </CornerDialogClose>
      </div>
      <Divider />
      <dl className="flex flex-col px-6 pt-5 pb-[25px]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <dt className="text-sm leading-5 text-[#8d8d8d]">Account Number:</dt>
            <dd className="text-[28px] leading-9 font-medium tracking-[0.3px] text-[#000]">{account.number}</dd>
          </div>
          <CopyButton value={account.number} label="account number" />
        </div>
        <dt className="mt-3 text-sm leading-5 text-[#8d8d8d]">Account Name:</dt>
        <dd className="mt-[3px] text-base leading-5 text-[#000]">{name}</dd>
        <dt className="mt-[13px] text-sm leading-5 text-[#8d8d8d]">Bank Name:</dt>
        <dd className="mt-[3px] text-base leading-5 text-[#000]">{account.bankName}</dd>
      </dl>
      <Divider />
      <div className="grid grid-cols-2 gap-3 p-6">
        <Button variant="light-outline" size="xl" onClick={() => setConfirmingSignOut(true)}>
          Log Out
        </Button>
        <Button asChild variant="brand" size="xl">
          <Link to="/settings" onClick={close}>
            View Profile
          </Link>
        </Button>
      </div>
    </CornerDialog>
  )
}
