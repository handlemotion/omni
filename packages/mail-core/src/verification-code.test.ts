import { expect, test } from "vitest";
import { verificationCodeCandidates } from "./verification-code";

test("verificationCodeCandidates extracts digits, grouped digits, and mixed codes while skipping IPs, years, prices, and URLs", () => {
  const text = [
    "Verification code",
    "",
    "Enter the following verification code when prompted:",
    "",
    "654705",
    "",
    "Requested from 2806:106e:19:29b3:8584:9412:ad7f:9b94 at 14 November 2026, 23:14 CST.",
    "Link: https://example.com/verify?token=998877&id=ABCD1234",
    "Total $4500.00 © 2026",
  ].join("\n");
  expect(verificationCodeCandidates({ subject: "Your verification code", text })).toEqual([
    "654705",
  ]);
});

test("verificationCodeCandidates normalizes grouped digits and preserves multiple candidates for Decision 2", () => {
  expect(
    verificationCodeCandidates({
      subject: "731 204 is your Acme code",
      text: "Order #881204 is ready. Enter WDJB-MJ4T or 731 204.",
    }),
  ).toEqual(["731204", "WDJB-MJ4T"]);

  expect(
    verificationCodeCandidates({
      subject: "Codes",
      text: "Your code is 111222.\nYour backup code is 333444.\nRef: A123456B",
    }),
  ).toEqual(["111222", "333444", "A123456B"]);
});

test("verificationCodeCandidates skips plain uppercase words and years", () => {
  expect(
    verificationCodeCandidates({
      subject: "IMPORTANT NOTICE 2026",
      text: "WELCOME TO ACME IN 2025. Total: $1,250.00.",
    }),
  ).toEqual([]);
});
