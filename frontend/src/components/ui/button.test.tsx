import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button } from "./button";

describe("Button", () => {
  it("renders its children with button semantics", () => {
    const markup = renderToStaticMarkup(createElement(Button, null, "Continue"));

    expect(markup).toContain("<button");
    expect(markup).toContain('data-slot="button"');
    expect(markup).toContain("Continue");
  });
});
