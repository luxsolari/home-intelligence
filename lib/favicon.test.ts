import { describe, expect, it } from "vitest";
import { FAVICON_URLS } from "./favicon";

describe("FAVICON_URLS", () => {
  it("versions every favicon asset with the current release", () => {
    expect(FAVICON_URLS).toEqual({
      light: "/icon-light-32x32.png?v=0.21.1",
      dark: "/icon-dark-32x32.png?v=0.21.1",
      svg: "/icon.svg?v=0.21.1",
      apple: "/apple-icon.png?v=0.21.1",
    });
  });
});
