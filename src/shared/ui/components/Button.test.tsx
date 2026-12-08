import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "./Button";

describe("Button", () => {
  it("applies the primary background classes by default", () => {
    const html = renderToStaticMarkup(<Button>Save</Button>);
    expect(html).toContain("bg-primary-action");
    expect(html).toContain("hover:bg-primary-action-hover");
  });

  it("omits preset color classes for variant='custom' so custom Tailwind backgrounds are not overridden", () => {
    const html = renderToStaticMarkup(
      <Button variant="custom" className="bg-blue-600 text-white shadow-md hover:bg-blue-700">
        Save future
      </Button>,
    );
    expect(html).toContain("bg-blue-600");
    expect(html).toContain("hover:bg-blue-700");
    expect(html).not.toContain("bg-primary-action");
    expect(html).not.toContain("hover:bg-primary-action-hover");
  });
});
