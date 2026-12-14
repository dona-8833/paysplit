import { QueryClient, type QueryKey } from "@tanstack/react-query"

import { isApiError } from "./api-client"

/** Retry flaky network/server failures once; never retry client errors (4xx) such as 401 or 429. */
function shouldRetry(failureCount: number, error: unknown) {
  if (isApiError(error) && error.status >= 400 && error.status < 500) return false
  return failureCount < 1
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      // Data stays fresh for 30 seconds, so moving between pages reuses it instead of asking the
      // API again; a save still refreshes what it changed at once (invalidation ignores this).
      queries: { retry: shouldRetry, refetchOnWindowFocus: false, staleTime: 30_000 },
      mutations: { retry: false },
    },
  })
}

export const queryClient = createQueryClient()

/** First segment of every admin query and mutation key: the admin console's own cache namespace. */
export const ADMIN_KEY = "admin"

const isAdminKey = (key: QueryKey | undefined) => key?.[0] === ADMIN_KEY

/** Customer sign-out: drops every customer query and mutation, leaving an admin session's cache alone. */
export function clearCustomerCache(client: QueryClient) {
  client.cancelQueries({ predicate: (query) => !isAdminKey(query.queryKey) })
  client.removeQueries({ predicate: (query) => !isAdminKey(query.queryKey) })
  const mutations = client.getMutationCache()
  mutations.getAll().filter((mutation) => !isAdminKey(mutation.options.mutationKey)).forEach((mutation) => mutations.remove(mutation))
}

/** Admin sign-out: drops only the admin namespace. */
export function clearAdminCache(client: QueryClient) {
  client.cancelQueries({ queryKey: [ADMIN_KEY] })
  client.removeQueries({ queryKey: [ADMIN_KEY] })
  const mutations = client.getMutationCache()
  mutations.getAll().filter((mutation) => isAdminKey(mutation.options.mutationKey)).forEach((mutation) => mutations.remove(mutation))
}
