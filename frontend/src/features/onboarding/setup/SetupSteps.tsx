import { useRef, useState, type ReactNode } from "react"
import { Check } from "lucide-react"
import { Checkbox } from "radix-ui"

import { ChoiceCards } from "@/components/ui/choice-cards"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { SelectField, type SelectOption } from "@/components/ui/select-field"
import { TextField } from "@/components/ui/text-field"
import { SALARY_DAYS, SHORT_MONTH_HELP } from "@/features/salary-account/schedule"
import { formatAmountInput, formatNaira, parseAmountInput } from "@/lib/format"
import {
  ACCENT_COLORS,
  BANKS,
  PRIORITIES,
  RECIPIENT_CATEGORIES,
  resolveAccountName,
  WALLET_CATEGORIES,
  type AllocationMethod,
  type DestinationType,
  type SetupData,
  type SetupErrors as Errors,
} from "./setup"


export function StepHeading({ children }: { children: ReactNode }) {
  return <h3 className="font-dm-sans text-lg leading-7 font-medium text-ink-900">{children}</h3>
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex w-full flex-col items-start gap-5 sm:flex-row">{children}</div>
}


type FieldsProps = {
  data: SetupData
  update: (patch: Partial<SetupData>) => void
  errors: Errors
}

type StandaloneFieldsProps = FieldsProps & {
  /** Show the step heading; off when the fields fill their own modal. */
  showHeading?: boolean
}

export function IncomeFields({ data, update, errors }: FieldsProps) {
  return (
    <>
      <StepHeading>Salary Income Source</StepHeading>
      <TextField
        label="Employer"
        placeholder="Talent Nation"
        autoComplete="organization"
        value={data.employer}
        onChange={(event) => update({ employer: event.target.value })}
        error={errors.employer}
      />
      <Row>
        <TextField
          label="Monthly Salary Amount"
          inputMode="numeric"
          placeholder="₦850,000"
          value={formatAmountInput(data.monthlySalary)}
          onChange={(event) => update({ monthlySalary: parseAmountInput(event.target.value) })}
          error={errors.monthlySalary}
        />
        <SelectField
          label="Expected Payday Day of Month"
          options={SALARY_DAYS}
          value={String(data.payday)}
          aria-describedby="payday-help"
          onChange={(event) => update({ payday: Number(event.target.value) })}
          error={errors.payday}
        />
      </Row>
      <p id="payday-help" className="-mt-2 text-sm leading-5 text-ink-600">
        {SHORT_MONTH_HELP}
      </p>
    </>
  )
}

export function WalletFields({ data, update, errors, showHeading = true }: StandaloneFieldsProps) {
  const color = ACCENT_COLORS.find((entry) => entry.name === data.walletColor) ?? ACCENT_COLORS[0]
  return (
    <>
      {showHeading && <StepHeading>Create First Wallet</StepHeading>}
      <Row>
        <TextField
          label="Wallet Name *"
          placeholder="e.g Children school fees"
          value={data.walletName}
          onChange={(event) => update({ walletName: event.target.value })}
          error={errors.walletName}
        />
        <SelectField
          label="Select Category"
          options={WALLET_CATEGORIES}
          value={data.walletCategory}
          onChange={(event) => update({ walletCategory: event.target.value })}
        />
      </Row>
      <Row>
        <div className="flex w-full min-w-0 flex-col gap-1.5">
          <TextField
            label="Budget Target Amount (₦)"
            inputMode="numeric"
            placeholder="e.g ₦1,500,000"
            disabled={data.noWalletTarget}
            value={formatAmountInput(data.walletTarget)}
            onChange={(event) => update({ walletTarget: parseAmountInput(event.target.value) })}
            error={errors.walletTarget}
            className="disabled:cursor-not-allowed"
          />
          <label className="flex items-start gap-2">
            <span className="flex items-center justify-center pt-0.5">
              <Checkbox.Root
                checked={data.noWalletTarget}
                onCheckedChange={(checked) => update({ noWalletTarget: checked === true, walletTarget: "" })}
                className="flex size-4 items-center justify-center rounded-[4px] border border-ink-300 bg-[#fff] focus-visible:ring-3 focus-visible:ring-blue-500/30 focus-visible:outline-none data-[state=checked]:border-blue-500 data-[state=checked]:bg-blue-500"
              >
                <Checkbox.Indicator>
                  <Check className="size-3 text-[#fff]" strokeWidth={3} />
                </Checkbox.Indicator>
              </Checkbox.Root>
            </span>
            <span className="text-sm leading-5 font-medium text-ink-700">No Targeted Amount</span>
          </label>
        </div>
        <SelectField
          label="Accent Color"
          options={ACCENT_COLORS.map((entry) => entry.name)}
          value={data.walletColor}
          onChange={(event) => update({ walletColor: event.target.value })}
          leading={
            <span className="size-[31px] shrink-0 rounded-full" style={{ backgroundColor: color.value }} aria-hidden="true" />
          }
        />
      </Row>
    </>
  )
}

export function RecipientFields({ data, update, errors, showHeading = true }: StandaloneFieldsProps) {
  const [resolving, setResolving] = useState(false)
  const lookupId = useRef(0)

  // Look the account name up as soon as a bank and a full 10-digit number are entered.
  function changeAccount(patch: { bank?: string; accountNumber?: string }) {
    const bank = patch.bank ?? data.bank
    const accountNumber = patch.accountNumber ?? data.accountNumber
    update({ ...patch, accountName: null })
    const id = ++lookupId.current
    if (!bank || accountNumber.length !== 10) {
      setResolving(false)
      return
    }
    setResolving(true)
    resolveAccountName(bank, accountNumber).then((accountName) => {
      if (id !== lookupId.current) return
      setResolving(false)
      update({ accountName })
    })
  }

  return (
    <>
      {showHeading && <StepHeading>Create First Recipient/Beneficiary</StepHeading>}
      <div
        className={
          showHeading ? "flex w-full flex-col gap-5 rounded-[20px] border border-[#f1f1f1] p-5" : "flex w-full flex-col gap-5"
        }
      >
        <SelectField
          label="Bank Name *"
          placeholder="e.g Access bank"
          options={BANKS}
          value={data.bank}
          onChange={(event) => changeAccount({ bank: event.target.value })}
          error={errors.bank}
        />
        <Row>
          <div className="flex w-full min-w-0 flex-col gap-1.5">
            <TextField
              label="Account Number (10 Digits)"
              inputMode="numeric"
              maxLength={10}
              placeholder="e.g 1234567898"
              value={data.accountNumber}
              onChange={(event) => changeAccount({ accountNumber: event.target.value.replace(/\D/g, "") })}
              error={errors.accountNumber}
            />
            <div aria-live="polite" className="min-h-5">
              {resolving && <p className="text-sm leading-5 text-ink-500">Checking account name…</p>}
              {!resolving && data.accountName && (
                <p className="flex items-center gap-2 font-dm-sans text-base leading-5 text-[#093]">
                  {data.accountName}
                  <img src="/images/setup/tick-circle-green.svg" alt="verified" width={20} height={20} className="block size-5" />
                </p>
              )}
            </div>
          </div>
          <SelectField
            label="Select Category"
            options={RECIPIENT_CATEGORIES}
            value={data.recipientCategory}
            onChange={(event) => update({ recipientCategory: event.target.value })}
          />
        </Row>
        <TextField
          label="Payment Narration / Reference Note (optional)"
          placeholder="e.g., payment for rent"
          value={data.narration}
          onChange={(event) => update({ narration: event.target.value })}
        />
      </div>
    </>
  )
}

type RuleFieldsProps = StandaloneFieldsProps & {
  /**
   * Wallets and beneficiaries to choose from, by destination type (value: id).
   * Without them, the wizard offers the wallet and recipient set up in its earlier steps.
   */
  destinations?: Record<DestinationType, SelectOption[]>
}

export function RuleFields({ data, update, errors, showHeading = true, destinations }: RuleFieldsProps) {
  const isPercentage = data.allocationMethod === "percentage"
  const walletOption = data.walletName.trim()
    ? `${data.walletName.trim()} (current bal: ${formatNaira(0)}.00)`
    : `Rent & Housing (current bal: ${formatNaira(0)}.00)`
  const beneficiaryOption = data.accountName
    ? `${data.accountName} · ${data.bank} ${data.accountNumber.slice(-4)}`
    : "No beneficiary added yet"
  const setupOption = data.destination === "wallet" ? walletOption : beneficiaryOption
  const isWallet = data.destination === "wallet"

  return (
    <>
      {showHeading && <StepHeading>Create First Split Rule</StepHeading>}
      <Row>
        <TextField
          label="Rule Name *"
          placeholder="e.g Payment for gbese"
          value={data.ruleName}
          onChange={(event) => update({ ruleName: event.target.value })}
          error={errors.ruleName}
        />
        <SelectField
          label="Priority"
          options={PRIORITIES}
          value={data.priority}
          onChange={(event) => update({ priority: event.target.value })}
        />
      </Row>
      <ChoiceCards<DestinationType>
        name="destination"
        label="Destination Type *"
        showLabel
        value={data.destination}
        onChange={(destination) => update({ destination, destinationId: "" })}
        options={[
          {
            value: "wallet",
            title: "Move to Wallet",
            detail: "Internal budget, savings account.",
            icon: <img src="/images/setup/wallet-dark.svg" alt="" width={24} height={24} className="block size-6" />,
          },
          {
            value: "beneficiary",
            title: "Send to Beneficiary",
            detail: "External bank payout",
            icon: <img src="/images/setup/people.svg" alt="" width={24} height={24} className="block size-6" />,
          },
        ]}
      />
      {destinations ? (
        <SelectField
          label={isWallet ? "Select Wallet *" : "Select Beneficiary *"}
          placeholder={isWallet ? "Choose a wallet" : "Choose a beneficiary"}
          options={destinations[data.destination]}
          value={data.destinationId}
          onChange={(event) => update({ destinationId: event.target.value })}
          error={errors.destinationId}
        />
      ) : (
        <SelectField
          label={isWallet ? "Select Wallet *" : "Select Beneficiary *"}
          options={[setupOption]}
          value={setupOption}
          onChange={() => undefined}
        />
      )}
      <div className="flex w-full flex-col gap-1.5">
        <SegmentedControl<AllocationMethod>
          label="Allocation Method & Value *"
          value={data.allocationMethod}
          options={[
            { value: "fixed", label: "Fix Amount (₦)" },
            { value: "percentage", label: "Percentage (%)" },
          ]}
          onChange={(allocationMethod) => update({ allocationMethod, allocationValue: "" })}
        />
        <TextField
          label={isPercentage ? "Percentage of salary" : "Amount"}
          hideLabel
          inputMode="numeric"
          placeholder={isPercentage ? "e.g 20%" : "e.g ₦30,000"}
          value={
            isPercentage
              ? data.allocationValue && `${data.allocationValue}%`
              : formatAmountInput(data.allocationValue)
          }
          onChange={(event) => update({ allocationValue: parseAmountInput(event.target.value) })}
          error={errors.allocationValue}
        />
      </div>
    </>
  )
}
