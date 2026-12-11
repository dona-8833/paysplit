import { DEMO_USER } from "@/config/constants"
import { createStore } from "@/lib/store"

/**
 * The signed-in user's photo and tier for the header and profile card, which the API doesn't serve
 * yet (changes reset on reload), plus the name and email from the last session for the header.
 * Everything else about the profile comes from the server: GET /me/profile and GET /auth/me.
 */
export type Profile = {
  firstName: string
  lastName: string
  email: string
  avatarUrl: string
  tier: string
}

const INITIAL_PROFILE: Profile = {
  firstName: DEMO_USER.firstName,
  lastName: "Clarke",
  email: "paulclarke@gmail.com",
  avatarUrl: DEMO_USER.avatarUrl,
  tier: DEMO_USER.tier,
}

const store = createStore(INITIAL_PROFILE)

export const useProfile = store.use
export const resetProfile = () => store.reset()

export function updateProfile(patch: Partial<Profile>) {
  store.set((profile) => ({ ...profile, ...patch }))
}

export function fullName(profile: Pick<Profile, "firstName" | "lastName">) {
  return `${profile.firstName} ${profile.lastName}`.trim()
}
