import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MaskedField } from "./MaskedField";

describe("MaskedField", () => {
  it("masks all but the last four characters", () => {
    const markup = renderToStaticMarkup(
      createElement(MaskedField, { label: "Account", value: "123456789" }),
    );

    expect(markup).toContain("*****6789");
    expect(markup).not.toContain("12345");
  });
});
