import { describe, expect, it } from "vitest"

import { toCsv } from "./csv"

describe("toCsv", () => {
  it("quotes cells and escapes quotes", () => {
    expect(toCsv([["Name", "Note"], ["Funke", 'said "hi", then left']])).toBe('"Name","Note"\n"Funke","said ""hi"", then left"')
  })
})
