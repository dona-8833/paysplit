import { useState } from "react"

import { SegmentedControl } from "@/components/ui/segmented-control"
import { Switch } from "@/components/ui/switch"
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENTS,
  setNotification,
  useProfile,
  type NotificationChannel,
} from "@/lib/profile"
import { SettingsSection } from "./SettingsSection"

/** Which events notify the user, per channel. */
export function NotificationSettings() {
  const { notifications } = useProfile()
  const [channel, setChannel] = useState<NotificationChannel>("push")
  const channelLabel = NOTIFICATION_CHANNELS.find((entry) => entry.value === channel)?.label

  return (
    <SettingsSection title="Notifications" cardClassName="pt-[14px] pb-[23px]">
      <div className="font-dm-sans">
        <SegmentedControl
          label="Notification channel"
          hideLabel
          variant="brand"
          options={NOTIFICATION_CHANNELS}
          value={channel}
          onChange={setChannel}
        />
      </div>
      <ul aria-label={channelLabel} className="mt-[17px] flex flex-col gap-[19px]">
        {NOTIFICATION_EVENTS.map((event) => {
          const id = `notify-${channel}-${event.id}`
          return (
            <li key={event.id} className="flex items-center justify-between gap-4">
              <label htmlFor={id} className="text-base leading-6 text-[#000]">
                {event.label}
              </label>
              <Switch
                id={id}
                checked={notifications[channel][event.id]}
                onCheckedChange={(checked) => setNotification(channel, event.id, checked)}
              />
            </li>
          )
        })}
      </ul>
    </SettingsSection>
  )
}
