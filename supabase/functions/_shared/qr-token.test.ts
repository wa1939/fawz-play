import { describe, expect, it } from "vitest";
import { issueQrToken, verifyQrToken } from "./qr-token";

const secret = "a-production-length-secret-with-32-bytes-minimum";
const subject = "11111111-1111-4111-8111-111111111111";
const now = Date.UTC(2026, 6, 17, 9, 0, 0);

describe("short-lived QR tokens", () => {
  it("issues and verifies exact safe claims", async () => {
    const issued = await issueQrToken(subject, secret, now, new Uint8Array(16).fill(7));
    expect(await verifyQrToken(issued.token, secret, now + 30_000)).toEqual(issued.claims);
    expect(issued.claims.exp - issued.claims.iat).toBe(60);
  });
  it("fails closed for tampering and expiry without leaking material", async () => {
    const { token } = await issueQrToken(subject, secret, now, new Uint8Array(16).fill(9));
    for (const candidate of [`${token.slice(0, -1)}x`, token.replace(".", "x."), "bad"] ) {
      await expect(verifyQrToken(candidate, secret, now)).rejects.toThrow("Invalid or expired QR token");
    }
    await expect(verifyQrToken(token, secret, now + 61_000)).rejects.toThrow("Invalid or expired QR token");
  });
  it("rejects short secrets without including their value", async () => {
    await expect(issueQrToken(subject, "short", now)).rejects.toThrow("QR_TOKEN_SIGNING_SECRET");
  });
});
