import { describe, expect, it } from "vitest";
import { shouldMarkSpam, truncateToTokens, usageMonth, usagePeriod, viewFor } from "./policy.ts";

describe("viewFor and shouldMarkSpam", () => {
  it("routes AI views only at or above the auto-file threshold", () => {
    expect(viewFor({ view: "needs_reply", confidence: 0.7, source: "ai" })).toBe("needs_reply");
    expect(viewFor({ view: "needs_reply", confidence: 0.699, source: "ai" })).toBe(null);
    expect(viewFor({ view: "needs_reply", confidence: 0.65, source: "ai" }, 0.6)).toBe(
      "needs_reply",
    );
    expect(viewFor({ view: "needs_reply", confidence: 1, source: "fallback" })).toBe(null);
  });

  it("moves spam only on a rule or high-confidence AI judgment", () => {
    expect(shouldMarkSpam({ spam: true, confidence: 1, source: "rule" })).toBe(true);
    expect(shouldMarkSpam({ spam: true, confidence: 0.9, source: "ai" })).toBe(true);
    expect(shouldMarkSpam({ spam: true, confidence: 0.89, source: "ai" })).toBe(false);
    expect(shouldMarkSpam({ spam: false, confidence: 1, source: "ai" })).toBe(false);
    expect(shouldMarkSpam({ spam: true, confidence: 1, source: "fallback" })).toBe(false);
  });
});

describe("truncateToTokens", () => {
  it("keeps short text intact and cuts long text to the budget with a marker", () => {
    expect(truncateToTokens("short", 100)).toBe("short");
    const long = "word ".repeat(10_000);
    const cut = truncateToTokens(long, 100);
    expect(cut.length).toBeLessThanOrEqual(300);
    expect(cut.endsWith("[truncated]")).toBe(true);
  });

  it("never splits a surrogate pair", () => {
    const cut = truncateToTokens("🔑".repeat(1_000), 10);
    expect(cut).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});

describe("usageMonth", () => {
  const at = (iso: string) => new Date(iso);
  const month = (anchor: string, now: string) => {
    const { start, end } = usageMonth(at(anchor), at(now));
    return [start.toISOString(), end.toISOString()];
  };

  it("resets at the anchor's day and time, not at midnight", () => {
    expect(month("2026-01-10T15:30:00Z", "2026-03-10T15:29:59Z")).toEqual([
      "2026-02-10T15:30:00.000Z",
      "2026-03-10T15:30:00.000Z",
    ]);
    expect(month("2026-01-10T15:30:00Z", "2026-03-10T15:30:00Z")).toEqual([
      "2026-03-10T15:30:00.000Z",
      "2026-04-10T15:30:00.000Z",
    ]);
  });

  it("clamps a late anchor day to short months without drifting", () => {
    expect(month("2026-01-31T00:00:00Z", "2026-02-15T00:00:00Z")).toEqual([
      "2026-01-31T00:00:00.000Z",
      "2026-02-28T00:00:00.000Z",
    ]);
    expect(month("2026-01-31T00:00:00Z", "2026-03-05T00:00:00Z")).toEqual([
      "2026-02-28T00:00:00.000Z",
      "2026-03-31T00:00:00.000Z",
    ]);
    expect(month("2027-12-31T00:00:00Z", "2028-02-29T12:00:00Z")).toEqual([
      "2028-02-29T00:00:00.000Z",
      "2028-03-31T00:00:00.000Z",
    ]);
  });

  it("splits a year-old anchor into monthly windows across the year boundary", () => {
    expect(month("2025-11-20T08:00:00Z", "2026-01-05T00:00:00Z")).toEqual([
      "2025-12-20T08:00:00.000Z",
      "2026-01-20T08:00:00.000Z",
    ]);
  });
});

describe("usagePeriod", () => {
  const at = (iso: string) => new Date(iso);

  it("uses Stripe's own monthly period while now is inside it", () => {
    const period = usagePeriod(
      {
        periodStart: at("2026-02-28T00:00:00Z"),
        periodEnd: at("2026-03-31T00:00:00Z"),
        interval: "month",
      },
      at("2026-03-29T00:00:00Z"),
    );
    expect(period).toEqual({ start: at("2026-02-28T00:00:00Z"), end: at("2026-03-31T00:00:00Z") });
  });

  it("splits a yearly period into months", () => {
    const period = usagePeriod(
      {
        periodStart: at("2026-01-15T00:00:00Z"),
        periodEnd: at("2027-01-15T00:00:00Z"),
        interval: "year",
      },
      at("2026-06-20T00:00:00Z"),
    );
    expect(period).toEqual({ start: at("2026-06-15T00:00:00Z"), end: at("2026-07-15T00:00:00Z") });
  });
});
