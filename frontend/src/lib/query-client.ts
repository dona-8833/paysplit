import { QueryClient } from "@tanstack/react-query"

import { isApiError } from "./api-client"

/** Retry flaky network/server failures once; never retry client errors (4xx) such as 401 or 429. */
function shouldRetry(failureCount: number, error: unknown) {
  if (isApiError(error) && error.status >= 400 && error.status < 500) return false
  return failureCount < 1
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  })
}

export const queryClient = createQueryClient()
