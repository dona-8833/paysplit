import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { maskAccount } from "@/lib/mask";

import { MaskedField } from "./MaskedField";

describe("MaskedField", () => {
  it.each([
    ["a full value", "0123456789"],
    ["the old API format", "******6789"],
    ["the new API format", "••6789"],
  ])("renders %s as ••6789", (_, value) => {
    const markup = renderToStaticMarkup(createElement(MaskedField, { label: "Account", value }));

    expect(markup).toContain("••6789");
    expect(markup).not.toContain("*");
    expect(markup).not.toContain("012345");
  });

  it("shows the revealed value only while the caller passes it", () => {
    const markup = renderToStaticMarkup(
      createElement(MaskedField, { label: "Account", value: "••6789", revealedValue: "0123456789" }),
    );

    expect(markup).toContain("0123456789");
  });
});

describe("maskAccount", () => {
  it("never shows more than the last four characters", () => {
    expect(maskAccount("12 3456-7890")).toBe("••7890");
    expect(maskAccount("")).toBe("");
    expect(maskAccount(null)).toBe("");
  });
});
