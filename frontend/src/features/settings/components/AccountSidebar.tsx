import { WalletStack } from "@/components/common/WalletStack"
import { SUPPORT_EMAIL } from "@/config/constants"
import { walletStyle } from "@/features/destinations/format"
import { useWallets } from "@/features/destinations/hooks"
import { categoryLabel } from "@/features/destinations/types"
import { SalaryAccountView } from "@/features/salary-account/components/SalaryAccountView"
import { SettingsPanel, SettingsSection } from "./SettingsSection"

/** Salary account details, wallets and support, under the profile card. */
export function AccountSidebar() {
  const wallets = useWallets().data ?? []

  return (
    <SettingsPanel>
      <SettingsSection title="Account Details" cardClassName="px-[15px] py-[14px]">
        <SalaryAccountView variant="summary" />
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
                category: categoryLabel(wallet.category),
                // WalletStack shows naira; the API sends kobo.
                balance: wallet.available_balance_minor / 100,
                ...walletStyle(wallet.category),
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
