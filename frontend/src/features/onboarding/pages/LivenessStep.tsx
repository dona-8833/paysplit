import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate } from "react-router"

import { SuccessBadge } from "@/components/common/SuccessBadge"
import { Button } from "@/components/ui/button"
import { Modal, ModalActions, ModalTitle } from "@/components/ui/modal"
import { useCamera } from "@/hooks/useCamera"
import { StepCard } from "../components/KycFields"
import { invalidateOnboarding } from "../hooks"
import { useKyc } from "../kyc"

function CameraVideo({ stream, className }: { stream: MediaStream; className: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return <video ref={ref} autoPlay playsInline muted className={className} />
}

function IdentityApprovedModal() {
  const navigate = useNavigate()
  return (
    <Modal width={415} onClose={() => navigate("/setup")}>
      <div className="flex w-full flex-col items-center gap-5 p-6">
        <SuccessBadge height={226} offsetY={7.6} />
        <div className="flex w-full max-w-[367px] flex-col items-center gap-2 text-center">
          <ModalTitle className="text-2xl leading-[1.1] tracking-[-0.96px] text-[#232323]">Liveness Check Sent</ModalTitle>
          <p className="max-w-[330px] text-base leading-normal text-[#6c6c6c]">
            We&apos;re checking your details. Your onboarding progress updates as soon as the check is done.
          </p>
        </div>
      </div>
      <ModalActions divider="narrow" inset={false}>
        <Button asChild variant="brand" size="xl">
          <Link to="/setup">Continue to Setup Checklist</Link>
        </Button>
      </ModalActions>
    </Modal>
  )
}

export function LivenessStep() {
  const { update } = useKyc()
  const { stream, status } = useCamera()
  const captureRef = useRef<HTMLVideoElement>(null)
  const [approved, setApproved] = useState(false)
  const queryClient = useQueryClient()

  function takeShot() {
    const video = captureRef.current
    if (video && video.videoWidth) {
      const canvas = document.createElement("canvas")
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      canvas.getContext("2d")?.drawImage(video, 0, 0)
      update({ selfie: canvas.toDataURL("image/jpeg", 0.9) })
    }
    // Progress comes from the server; refresh it rather than marking the step done locally.
    void invalidateOnboarding(queryClient)
    setApproved(true)
  }

  return (
    <>
      <StepCard
        title="Biometric Liveness Verification"
        description="Ensure you are in good lighting. Look directly into the camera frame."
        submitLabel="Take shot"
        submitDisabled={status === "starting"}
        onSubmit={takeShot}
      >
        <div className="flex w-full flex-col items-center gap-3">
          <div className="relative flex h-[329px] w-full items-center justify-center overflow-clip rounded-[20px] border border-[rgb(255_255_255/13%)] bg-[#fff]">
            {/* Faint full-frame backdrop behind the face oval */}
            {stream ? (
              <CameraVideo
                stream={stream}
                className="absolute inset-0 size-full -scale-x-100 rounded-[20px] object-cover opacity-[0.07]"
              />
            ) : (
              <img
                src="/images/kyc/selfie-backdrop.jpg"
                alt=""
                className="absolute inset-0 size-full max-w-none rounded-[20px] object-cover opacity-[0.07]"
              />
            )}
            <div className="relative size-[259px] overflow-hidden rounded-full border-[3.49px] border-[#093]">
              {stream ? (
                <video
                  ref={(element) => {
                    captureRef.current = element
                    if (element && element.srcObject !== stream) element.srcObject = stream
                  }}
                  autoPlay
                  playsInline
                  muted
                  aria-label="Camera preview"
                  className="size-full -scale-x-100 object-cover"
                />
              ) : (
                <img
                  src="/images/kyc/selfie-face.jpg"
                  alt="Example of a face positioned inside the oval"
                  className="absolute top-[-0.33%] left-0 h-[133.33%] w-full max-w-none"
                />
              )}
            </div>
          </div>
          <p className="w-full text-center text-sm leading-5 font-medium text-[#000]" aria-live="polite">
            {status === "unavailable"
              ? "Camera unavailable. Allow camera access in your browser to take a live photo."
              : "Position your face inside the oval"}
          </p>
        </div>
      </StepCard>
      {approved && <IdentityApprovedModal />}
    </>
  )
}
