import { describe, expect, it } from "vitest";
import { APP_VERSION } from "./changelog";
import { FAVICON_URLS } from "./favicon";

describe("FAVICON_URLS", () => {
  it("versions every favicon asset with the current release", () => {
    expect(FAVICON_URLS).toEqual({
      light: `/icon-light-32x32.png?v=${APP_VERSION}`,
      dark: `/icon-dark-32x32.png?v=${APP_VERSION}`,
      svg: `/icon.svg?v=${APP_VERSION}`,
      apple: `/apple-icon.png?v=${APP_VERSION}`,
    });
  });
});
