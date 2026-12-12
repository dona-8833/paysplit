import { api } from "@/lib/api-client"

/** GET/PUT /me/avatar. `avatar_url` is a data URL, or null when there's no photo. */
export type AvatarOut = { avatar_url: string | null; updated_at: string | null }

export function getAvatar() {
  return api.get<AvatarOut>("/me/avatar")
}

export function putAvatar(image: string) {
  return api.put<AvatarOut>("/me/avatar", { image })
}

export function deleteAvatar() {
  return api.delete<void>("/me/avatar")
}
