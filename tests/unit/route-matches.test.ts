import { describe, expect, it } from "vitest";
import { routeMatches } from "../../src/utils/route-matches";

describe("routeMatches", () => {
  it.each([
    ["/", "/", true],
    ["/boards", "/", false],
    ["/devices", "/devices", true],
    ["/devices/demo", "/devices", true],
    ["/devices-other", "/devices", false],
  ] as const)("matches %s against %s as %s", (pathname, href, expected) => {
    expect(routeMatches(pathname, href)).toBe(expected);
  });
});
