import crypto from "node:crypto";

export function hashPassword(password: string): string {
  return crypto
    .createHash("sha256")
    .update(`smartclinic::${password}`)
    .digest("hex");
}
