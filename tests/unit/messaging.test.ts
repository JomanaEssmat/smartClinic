import { describe, expect, it } from "vitest";
import { buildReminder, renderTemplate, smsUrl, toInternational, whatsAppUrl } from "@/lib/messaging";

const vars = { patient: "منى", doctor: "د. خالد", date: "السبت 19 ديسمبر", time: "10:00", branch: "المعادي", link: "https://x.test/c/abc" };

describe("messaging", () => {
  it("fills known placeholders and leaves unknown ones", () => {
    expect(renderTemplate("أهلاً {patient} مع {doctor} {unknown}", vars)).toBe("أهلاً منى مع د. خالد {unknown}");
    expect(renderTemplate("{constructor}", vars)).toBe("{constructor}");
  });

  it("appends the confirm link when the template has none", () => {
    expect(buildReminder("موعدك {time}", vars)).toBe("موعدك 10:00\nللتأكيد أو الإلغاء: https://x.test/c/abc");
    expect(buildReminder("اضغط {link}", vars)).toBe("اضغط https://x.test/c/abc");
  });

  it("builds WhatsApp and SMS links with the Egyptian country code", () => {
    expect(toInternational("01012345678")).toBe("201012345678");
    expect(whatsAppUrl("01012345678", "أ b")).toBe(`https://wa.me/201012345678?text=${encodeURIComponent("أ b")}`);
    expect(smsUrl("01012345678", "hi")).toBe("sms:+201012345678?body=hi");
  });
});
