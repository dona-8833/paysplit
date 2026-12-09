import { useState } from "react"
import { useNavigate } from "react-router"

import { ChoiceCards } from "@/components/ui/choice-cards"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { TextField } from "@/components/ui/text-field"
import { FileDropzone, StepCard } from "../components/KycFields"
import { NIGERIA_METHOD_LABELS, useKyc, type NigeriaMethod, type Region } from "../kyc"

const REGION_OPTIONS: Array<{ value: Region; title: string; detail: string }> = [
  { value: "nigeria", title: "Nigeria Identity", detail: "BVN + NIN" },
  { value: "international", title: "International ID", detail: "Passport / Driver's License" },
]

const ID_NUMBER_PATTERN = /^\d{11}$/

export function IdentityStep() {
  const navigate = useNavigate()
  const { data, update } = useKyc()
  const [error, setError] = useState<string>()
  const method = NIGERIA_METHOD_LABELS[data.nigeriaMethod]
  const isNigeria = data.region === "nigeria"

  function handleSubmit() {
    if (isNigeria) {
      if (!ID_NUMBER_PATTERN.test(data.idNumber.trim())) {
        setError(`Your ${method.short} is the 11-digit number linked to your phone`)
        return
      }
      setError(undefined)
      navigate("/kyc/identity/verify")
    } else {
      if (!data.document) {
        setError("Upload a photo of your document to continue")
        return
      }
      setError(undefined)
      navigate("/kyc/liveness")
    }
  }

  return (
    <StepCard
      title="Select Verification Region"
      description="Provide government identification credentials corresponding to your country."
      submitLabel={isNigeria ? `Verify ${method.short}` : "Submit for verification"}
      onSubmit={handleSubmit}
    >
      <ChoiceCards
        name="region"
        label="Verification region"
        value={data.region}
        options={REGION_OPTIONS}
        onChange={(region) => {
          setError(undefined)
          update({ region })
        }}
      />

      {isNigeria ? (
        <div className="flex w-full flex-col gap-1.5">
          <SegmentedControl<NigeriaMethod>
            label="Select Identity Verification Method *"
            value={data.nigeriaMethod}
            options={[
              { value: "bvn", label: NIGERIA_METHOD_LABELS.bvn.long },
              { value: "nin", label: NIGERIA_METHOD_LABELS.nin.long },
            ]}
            onChange={(nigeriaMethod) => update({ nigeriaMethod })}
          />
          <TextField
            label={method.long}
            hideLabel
            inputMode="numeric"
            maxLength={11}
            placeholder="e.g,. 22234918239"
            value={data.idNumber}
            onChange={(event) => update({ idNumber: event.target.value.replace(/\D/g, "") })}
            error={error}
          />
          <p className="text-sm leading-5 text-ink-600">
            {method.hint} Your identifier is strictly encrypted and transmitted via secure TLS to the approved
            verification provider. It is never logged in plaintext.
          </p>
        </div>
      ) : (
        <div className="flex w-full flex-col gap-1.5">
          <SegmentedControl
            label="Select Identity Verification Method *"
            value={data.internationalMethod}
            options={[
              { value: "passport", label: "Passport" },
              { value: "drivers-license", label: "Driver’s License" },
            ]}
            onChange={(internationalMethod) => update({ internationalMethod })}
          />
          <FileDropzone
            label={data.internationalMethod === "passport" ? "Passport photo page" : "Driver’s license"}
            file={data.document}
            onChange={(document) => {
              setError(undefined)
              update({ document })
            }}
          />
          {error && <p className="text-sm leading-5 text-destructive">{error}</p>}
        </div>
      )}
    </StepCard>
  )
}
