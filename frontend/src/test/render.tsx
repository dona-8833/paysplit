import type { ReactElement, ReactNode } from "react"
import { QueryClientProvider } from "@tanstack/react-query"
import { render } from "@testing-library/react"
import { createMemoryRouter, RouterProvider, type RouteObject } from "react-router"
import { vi } from "vitest"

import { createQueryClient } from "@/lib/query-client"

import { LocationProbe } from "./LocationProbe"

type Entry = string | { pathname: string; state?: unknown }

/**
 * Renders routes in a memory router with a fresh query client. Any path not listed
 * renders a probe exposing the pathname and router state.
 */
export function renderRoutes(routes: RouteObject[], initialEntry: Entry) {
  const router = createMemoryRouter([...routes, { path: "*", element: <LocationProbe /> }], {
    initialEntries: [initialEntry],
  })
  const queryClient = createQueryClient()
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { ...view, router, queryClient }
}

export function renderRoute(path: string, element: ReactElement, initialEntry: Entry = path) {
  return renderRoutes([{ path, element }], initialEntry)
}

/** A fetch Response with a JSON body. */
export function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  })
}

export function apiErrorBody(code: string, message: string, fields: Record<string, string> | null = null) {
  return { error: { code, message, fields } }
}

/** Replaces global fetch with a mock; queue replies with `mockResolvedValueOnce`. */
export function mockFetch() {
  const fetchMock = vi.fn<typeof fetch>()
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

/** The JSON body sent in the n-th fetch call. */
export function sentBody(fetchMock: ReturnType<typeof mockFetch>, call = 0) {
  return JSON.parse(String(fetchMock.mock.calls[call][1]?.body))
}

/** Answers fetches by URL suffix, e.g. { "/me/onboarding": [200, body] }. Unknown URLs get a 404. */
export function mockApi(routes: Record<string, [number, unknown] | (() => Response | Promise<Response>)>) {
  const fetchMock = mockFetch()
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    const match = Object.entries(routes).find(([suffix]) => url.pathname.endsWith(suffix))
    if (!match) return jsonResponse(404, apiErrorBody("NOT_FOUND", "Not found"))
    const reply = match[1]
    return typeof reply === "function" ? reply() : jsonResponse(reply[0], reply[1])
  })
  return fetchMock
}

/** Wraps static-markup renders in a fresh query client (components that read capabilities need one). */
export function withQueryClient(node: ReactNode) {
  return <QueryClientProvider client={createQueryClient()}>{node}</QueryClientProvider>
}

type ServeReply = Response | ((init: RequestInit | undefined, url: URL) => Response | Promise<Response>)

/**
 * Answers fetches by "METHOD /path-suffix" (query strings ignored); an array replies in turn and its
 * last entry repeats. Unknown routes get a 404. Returns the fetch mock to inspect calls.
 */
export function serveApi(routes: Record<string, ServeReply | ServeReply[]>) {
  const fetchMock = mockFetch()
  const counters: Record<string, number> = {}
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input instanceof Request ? input.url : input))
    const method = init?.method ?? "GET"
    // Longest suffix first, so "/wallets/w1/move-to-salary" beats "/wallets/w1".
    const key = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((route) => {
        const [m, suffix] = route.split(" ")
        return m === method && url.pathname.endsWith(suffix)
      })
    if (!key) return jsonResponse(404, apiErrorBody("NOT_FOUND", "Not found"))
    const list = ([] as ServeReply[]).concat(routes[key])
    const reply = list[Math.min(counters[key] ?? 0, list.length - 1)]
    counters[key] = (counters[key] ?? 0) + 1
    return typeof reply === "function" ? reply(init, url) : reply.clone()
  })
  return fetchMock
}
