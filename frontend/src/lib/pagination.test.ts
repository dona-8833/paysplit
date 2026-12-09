import { describe, expect, it } from "vitest"

import { pageItems, paginate } from "./pagination"

describe("pageItems", () => {
  it("lists every page when there are few", () => {
    expect(pageItems(1, 3)).toEqual([1, 2, 3])
  })

  it("shows the first five pages, then the last", () => {
    expect(pageItems(1, 10)).toEqual([1, 2, 3, 4, 5, "ellipsis-end", 10])
  })

  it("keeps the current page and its neighbours in view", () => {
    expect(pageItems(50, 205)).toEqual([1, "ellipsis-start", 49, 50, 51, "ellipsis-end", 205])
    expect(pageItems(204, 205)).toEqual([1, "ellipsis-start", 201, 202, 203, 204, 205])
  })
})

describe("paginate", () => {
  const items = Array.from({ length: 23 }, (_, index) => index)

  it("returns the requested page", () => {
    expect(paginate(items, 2, 10)).toEqual({ page: 2, pageCount: 3, rows: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19] })
  })

  it("clamps out-of-range pages", () => {
    expect(paginate(items, 9, 10).page).toBe(3)
    expect(paginate(items, 0, 10).page).toBe(1)
    expect(paginate([], 4, 10)).toEqual({ page: 1, pageCount: 1, rows: [] })
  })
})
