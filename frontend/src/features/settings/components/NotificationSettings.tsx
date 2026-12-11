import { useEffect, useId, useRef, useState } from "react"
import { Lock } from "lucide-react"

import { HintTooltip } from "@/components/common/HintTooltip"
import { Switch } from "@/components/ui/switch"
import { describeError } from "@/features/auth/errors"
import { SectionError, SectionSkeleton } from "@/features/dashboard/components/SectionState"
import { toast } from "@/lib/toast"

import { useNotificationPreferences, usePreferenceSaver } from "../hooks"
import type { NotificationChannelInfo, NotificationItem } from "../types"
import { RecentNotifications } from "./RecentNotifications"
import { SettingsPanel, SettingsSection } from "./SettingsSection"

const NOTIFICATIONS_NOTE =
  "These settings only change which emails you get. They never change how or when your money moves."
const MANDATORY_HINT = "Required for your account's security and service."
const SAVED_NOTICE_MS = 2500

/** /settings/notifications: switches per notification and channel, then the recent log (FR-24). */
export function NotificationSettings() {
  return (
    <SettingsPanel>
      <SettingsSection title="Notification preferences" cardClassName="flex flex-col gap-4 px-0 pt-[14px] pb-[18px]">
        <PreferencesTable />
      </SettingsSection>
      <SettingsSection title="Recent notifications" cardClassName="px-0 py-2">
        <RecentNotifications />
      </SettingsSection>
    </SettingsPanel>
  )
}

function PreferencesTable() {
  const preferences = useNotificationPreferences()
  const [status, setStatus] = useState("")
  const clearTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const tableId = useId()

  useEffect(() => () => clearTimeout(clearTimer.current), [])

  const save = usePreferenceSaver({
    onSaved: () => {
      setStatus("Saved")
      clearTimeout(clearTimer.current)
      clearTimer.current = setTimeout(() => setStatus(""), SAVED_NOTICE_MS)
    },
    onError: (error) => {
      setStatus("")
      toast({ tone: "error", message: `We couldn't save that change. ${describeError(error)}` })
    },
  })

  if (preferences.isPending) return <SectionSkeleton label="Loading notification preferences" lines={5} className="px-5 py-0" />
  if (preferences.isError) {
    return <SectionError what="your notification preferences" onRetry={() => void preferences.refetch()} className="px-5 py-0" />
  }

  const { channels, groups } = preferences.data
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 font-inter">
        <p className="max-w-[560px] text-sm leading-5 text-[#555653]">{NOTIFICATIONS_NOTE}</p>
        <p role="status" aria-live="polite" className="min-h-5 text-sm leading-5 font-medium text-[#3f7a4c]">
          {status}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] border-collapse font-inter text-left">
          <thead>
            <tr className="border-b border-[#efefef]">
              <th scope="col" className="px-5 pb-3 text-sm leading-5 font-medium text-[#727272]">
                Notification
              </th>
              {channels.map((channel) => (
                <th
                  key={channel.key}
                  id={`${tableId}-${channel.key}`}
                  scope="col"
                  className="w-[96px] px-2 pb-3 text-center text-sm leading-5 font-medium text-[#171918]"
                >
                  {channel.label}
                  {!channel.available && (
                    <span className="block text-xs leading-4 font-normal text-[#8d8d8d]">Not available yet</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((group) => (
            <tbody key={group.category}>
              <tr>
                <th
                  scope="colgroup"
                  colSpan={channels.length + 1}
                  className="bg-[#f9f9f9] px-5 py-2 text-xs leading-4 font-semibold tracking-[0.04em] text-[#555653] uppercase"
                >
                  {group.label}
                  {group.mandatory && <span className="ml-2 font-normal tracking-normal normal-case">Always on</span>}
                </th>
              </tr>
              {group.items.map((item) => (
                <PreferenceRow key={item.type} item={item} channels={channels} tableId={tableId} onChange={save} />
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </>
  )
}

type PreferenceRowProps = {
  item: NotificationItem
  channels: NotificationChannelInfo[]
  tableId: string
  onChange: (type: string, channel: string, enabled: boolean) => void
}

function PreferenceRow({ item, channels, tableId, onChange }: PreferenceRowProps) {
  const labelId = `${tableId}-${item.type}-label`
  const descriptionId = `${tableId}-${item.type}-description`
  return (
    <tr className="border-b border-[#f3f3f3] last:border-b-0">
      <th scope="row" className="px-5 py-3 align-top font-normal">
        <span id={labelId} className="block text-base leading-6 text-[#000]">
          {item.label}
        </span>
        <span id={descriptionId} className="block text-sm leading-5 text-[#727272]">
          {item.description}
        </span>
      </th>
      {channels.map((channel) => {
        const setting = item.channels[channel.key]
        const usable = channel.available && setting?.available
        return (
          <td key={channel.key} className="px-2 py-3 text-center align-middle">
            {!usable || !setting ? (
              <span className="text-sm text-[#c1c1c1]">
                <span aria-hidden="true">—</span>
                <span className="sr-only">
                  {item.label}: not available by {channel.label}
                </span>
              </span>
            ) : setting.locked ? (
              <span className="inline-flex items-center gap-1.5">
                <Switch
                  checked={setting.enabled}
                  disabled
                  aria-labelledby={`${labelId} ${tableId}-${channel.key}`}
                  aria-describedby={descriptionId}
                />
                <HintTooltip hint={setting.reason ?? MANDATORY_HINT}>
                  <Lock aria-hidden="true" className="size-3.5 text-[#8d8d8d]" />
                </HintTooltip>
              </span>
            ) : (
              <Switch
                checked={setting.enabled}
                aria-labelledby={`${labelId} ${tableId}-${channel.key}`}
                aria-describedby={descriptionId}
                onCheckedChange={(checked) => onChange(item.type, channel.key, checked)}
              />
            )}
          </td>
        )
      })}
    </tr>
  )
}
