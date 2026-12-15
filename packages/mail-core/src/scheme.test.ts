import { describe, expect, test } from "vitest";
import {
  asksScheme,
  composite,
  contrastRatio,
  forceColorScheme,
  MIN_SCHEME_CONTRAST,
  parseColor,
} from "./scheme.ts";

describe("parseColor", () => {
  test("reads the forms getComputedStyle returns", () => {
    expect(parseColor("rgb(0, 0, 0)")).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(parseColor("rgba(255, 255, 255, 0.5)")).toEqual({ r: 255, g: 255, b: 255, a: 0.5 });
    expect(parseColor("rgba(0, 0, 0, 0)")).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseColor("rgb(10 20 30 / 40%)")).toEqual({ r: 10, g: 20, b: 30, a: 0.4 });
    expect(parseColor("color(srgb 1 0 0.5)")).toEqual({ r: 255, g: 0, b: 127.5, a: 1 });
    expect(parseColor("transparent")?.a).toBe(0);
    expect(parseColor("#eaf2fe")).toEqual({ r: 234, g: 242, b: 254, a: 1 });
    expect(parseColor("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
  });

  test("gives up on colours it can't read, so they are never judged", () => {
    expect(parseColor("oklch(0.7 0.1 200)")).toBeNull();
    expect(parseColor("currentcolor")).toBeNull();
  });
});

const color = (value: string) => {
  const parsed = parseColor(value);
  if (!parsed) throw new Error(`unreadable colour ${value}`);
  return parsed;
};

describe("contrast", () => {
  const black = { r: 0, g: 0, b: 0, a: 1 };
  const white = { r: 255, g: 255, b: 255, a: 1 };

  test("black text on a black block is illegible; the receipt's grey on black is not", () => {
    expect(contrastRatio(black, black)).toBe(1);
    expect(contrastRatio(black, white)).toBeCloseTo(21);
    const navy = color("#0b1d33");
    expect(contrastRatio(black, navy)).toBeLessThan(MIN_SCHEME_CONTRAST);
    expect(contrastRatio(color("#d6d6d6"), black)).toBeGreaterThan(MIN_SCHEME_CONTRAST);
  });

  test("a designed muted footer on white still passes", () => {
    expect(contrastRatio(color("#999999"), white)).toBeGreaterThan(MIN_SCHEME_CONTRAST);
  });

  test("a translucent layer blends with what is under it", () => {
    expect(composite({ ...white, a: 0.5 }, black)).toEqual({ r: 127.5, g: 127.5, b: 127.5, a: 1 });
    expect(composite({ ...white, a: 0 }, black)).toEqual(black);
  });
});

describe("forceColorScheme", () => {
  test("turns the message's dark rules on or off whatever the system says", () => {
    expect(forceColorScheme("(prefers-color-scheme: dark)", "dark")).toBe("(width >= 0px)");
    expect(forceColorScheme("(prefers-color-scheme: dark)", "light")).toBe("(width < 0px)");
    expect(forceColorScheme("screen and (prefers-color-scheme:light)", "light")).toBe(
      "screen and (width >= 0px)",
    );
    expect(forceColorScheme("(PREFERS-COLOR-SCHEME : Dark), print", "light")).toBe(
      "(width < 0px), print",
    );
  });

  test("leaves other queries alone", () => {
    expect(forceColorScheme("(max-width: 600px)", "dark")).toBe("(max-width: 600px)");
    expect(asksScheme("(max-width: 600px)")).toBe(false);
    expect(asksScheme("only screen and (prefers-color-scheme: dark)")).toBe(true);
  });
});
