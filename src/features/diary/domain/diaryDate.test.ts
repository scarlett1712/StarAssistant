import { describe, expect, it } from "vitest";
import {
  formatShortCurrencyTag,
  isValidDateKey,
  isValidMonthKey,
  toAppDateKey,
  toAppMonthKey,
  toLocalDateKey,
} from "./diaryDate";
import { parseImageDataUrl } from "@/shared/domain/imageDataUrl";

describe("diaryDate", () => {
  it("validates date and month keys", () => {
    expect(isValidDateKey("2026-11-25")).toBe(true);
    expect(isValidDateKey("2026-11")).toBe(false);
    expect(isValidMonthKey("2026-11")).toBe(true);
    expect(isValidMonthKey("2026-11-25")).toBe(false);
  });

  it("formats local date key", () => {
    expect(toLocalDateKey(new Date(2026, 10, 5, 14, 30))).toBe("2026-11-05");
  });

  it("formats compact currency tags for photo badges", () => {
    expect(formatShortCurrencyTag(50000, "EXPENSE")).toBe("-50k");
    expect(formatShortCurrencyTag(1250000, "INCOME")).toBe("+1.3tr");
    expect(formatShortCurrencyTag(2000000, "INCOME")).toBe("+2tr");
    expect(formatShortCurrencyTag(500, "EXPENSE")).toBe("-500đ");
  });
});

describe("date key validation", () => {
  it("rejects impossible calendar dates", () => {
    expect(isValidDateKey("2026-13-45")).toBe(false);
    expect(isValidDateKey("2026-00-10")).toBe(false);
    expect(isValidDateKey("2026-02-30")).toBe(false);
    expect(isValidDateKey("2026-04-31")).toBe(false);
    expect(isValidDateKey("2026-11-00")).toBe(false);
    expect(isValidMonthKey("2026-13")).toBe(false);
    expect(isValidMonthKey("2026-00")).toBe(false);
  });

  it("accepts real dates including a leap day", () => {
    expect(isValidDateKey("2028-02-29")).toBe(true);
    expect(isValidDateKey("2026-02-29")).toBe(false);
    expect(isValidDateKey("2026-12-31")).toBe(true);
  });
});

describe("app time zone keys", () => {
  it("counts 00:00-07:00 in Vietnam as the new day even though UTC is still yesterday", () => {
    // 2026-12-03 18:30 UTC is 2026-12-04 01:30 in Vietnam.
    expect(toAppDateKey(new Date("2026-12-03T18:30:00Z"))).toBe("2026-12-04");
    expect(toAppMonthKey(new Date("2026-12-03T18:30:00Z"))).toBe("2026-12");
  });

  it("rolls the month over at Vietnam midnight", () => {
    expect(toAppMonthKey(new Date("2026-11-30T17:00:00Z"))).toBe("2026-12");
    expect(toAppMonthKey(new Date("2026-11-30T16:59:00Z"))).toBe("2026-11");
  });
});

describe("parseImageDataUrl", () => {
  const b64 = (bytes: number[]) => Buffer.from(bytes).toString("base64");
  const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10];
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00];
  const WEBP = [0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50];

  it("decodes a real JPEG, PNG and WebP", () => {
    expect(parseImageDataUrl(`data:image/jpeg;base64,${b64(JPEG)}`)?.contentType).toBe("image/jpeg");
    expect(parseImageDataUrl(`data:image/png;base64,${b64(PNG)}`)?.contentType).toBe("image/png");
    expect(parseImageDataUrl(`data:image/webp;base64,${b64(WEBP)}`)?.contentType).toBe("image/webp");
    expect(parseImageDataUrl(`data:image/jpeg;base64,${b64(JPEG)}`)?.bytes.length).toBe(JPEG.length);
  });

  it("rejects text that only has an image prefix", () => {
    expect(parseImageDataUrl(`data:image/jpeg;base64,${Buffer.from("hello world, not an image").toString("base64")}`)).toBeNull();
    expect(parseImageDataUrl("data:image/jpeg;base64,abc")).toBeNull();
  });

  it("rejects a declared type that does not match the bytes", () => {
    expect(parseImageDataUrl(`data:image/png;base64,${b64(JPEG)}`)).toBeNull();
  });

  it("rejects unsupported types and malformed base64", () => {
    expect(parseImageDataUrl(`data:image/svg+xml;base64,${b64(JPEG)}`)).toBeNull();
    expect(parseImageDataUrl("data:image/jpeg;base64,")).toBeNull();
    expect(parseImageDataUrl("data:image/jpeg;base64,/9j/4AAQ$$$")).toBeNull();
    expect(parseImageDataUrl("not a data url")).toBeNull();
  });
});
