import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { useAccessToken } from "@/features/auth/hooks"

import { deleteAvatar, getAvatar, putAvatar, type AvatarOut } from "./api"

export const avatarKey = ["me", "avatar"] as const

/** The signed-in user's photo (a data URL), or null for the placeholder. */
export function useAvatar() {
  const token = useAccessToken()
  const query = useQuery({
    queryKey: avatarKey,
    queryFn: getAvatar,
    enabled: Boolean(token),
    staleTime: 5 * 60_000,
  })
  return { ...query, url: query.data?.avatar_url ?? null }
}

export function useSaveAvatar() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: putAvatar,
    onSuccess: (saved) => queryClient.setQueryData<AvatarOut>(avatarKey, saved),
  })
}

export function useRemoveAvatar() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteAvatar,
    onSuccess: () => queryClient.setQueryData<AvatarOut>(avatarKey, { avatar_url: null, updated_at: null }),
  })
}
