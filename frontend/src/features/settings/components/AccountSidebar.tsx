import { AccountDetailsCard } from "@/components/common/AccountDetailsCard"
import { WalletStack } from "@/components/common/WalletStack"
import { DEMO_USER, SUPPORT_EMAIL } from "@/config/constants"
import { walletBalance } from "@/features/destinations/data"
import { walletStyle } from "@/features/destinations/format"
import { useDestinations } from "@/features/destinations/store"
import { fullName, useProfile } from "@/lib/profile"
import { SettingsPanel, SettingsSection } from "./SettingsSection"

/** Salary account details, wallets and support, under the profile card. */
export function AccountSidebar() {
  const profile = useProfile()
  const { wallets } = useDestinations()

  return (
    <SettingsPanel>
      <SettingsSection title="Account Details" cardClassName="p-0">
        <AccountDetailsCard
          className="border-0"
          accountNumber={DEMO_USER.account.number}
          details={[
            { label: "Account Name:", value: fullName(profile) },
            { label: "Bank Name:", value: DEMO_USER.account.bankName },
          ]}
        />
      </SettingsSection>

      <section aria-labelledby="settings-wallets" className="flex flex-col">
        <h2 id="settings-wallets" className="px-5 pt-[19px] pb-[17px] text-lg leading-[22px] text-[#171918]">
          Wallets
        </h2>
        {wallets.length > 0 ? (
          <div className="flex flex-col" style={{ height: 115 + (wallets.length - 1) * 71 }}>
            <WalletStack
              showChevron
              wallets={wallets.map((wallet) => ({
                id: wallet.id,
                name: wallet.name,
                category: wallet.category,
                balance: walletBalance(wallet),
                ...walletStyle(wallet),
                to: `/wallet/${wallet.id}`,
              }))}
            />
          </div>
        ) : (
          <p className="px-5 text-sm leading-5 text-[#727272]">No wallets yet.</p>
        )}
      </section>

      <SettingsSection title="Here to help" className="-mt-[34px]" cardClassName="px-5 pt-[17px] pb-5 font-dm-sans">
        <p className="text-sm leading-5 text-[#727272]">
          Questions about your account? Our support team is available around the clock.
        </p>
        <a href={`mailto:${SUPPORT_EMAIL}`} className="mt-[18px] inline-block text-sm leading-5 text-blue-500 hover:underline">
          Contact support →
        </a>
      </SettingsSection>
    </SettingsPanel>
  )
}
