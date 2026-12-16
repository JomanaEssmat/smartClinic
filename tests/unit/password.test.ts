import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/password";

describe("passwords", () => {
  it("hashes with a random salt and verifies", async () => {
    const a = await hashPassword("correct horse");
    const b = await hashPassword("correct horse");
    expect(a).toMatch(/^scrypt\$/);
    expect(a).not.toBe(b);
    expect(await verifyPassword("correct horse", a)).toEqual({ ok: true, needsRehash: false });
    expect((await verifyPassword("wrong", a)).ok).toBe(false);
  });

  it("accepts the legacy SHA-256 hash once and asks for a rehash", async () => {
    const legacy = createHash("sha256").update("smartclinic::demo1234").digest("hex");
    expect(await verifyPassword("demo1234", legacy)).toEqual({ ok: true, needsRehash: true });
    expect((await verifyPassword("other", legacy)).ok).toBe(false);
  });

  it("rejects a malformed stored hash", async () => {
    expect((await verifyPassword("x", "scrypt$16384$8$1$$")).ok).toBe(false);
  });
});
