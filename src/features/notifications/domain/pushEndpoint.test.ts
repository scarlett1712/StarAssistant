import { describe, expect, it } from "vitest";
import { hasValidPushKeys, isAllowedPushEndpoint, MAX_ENDPOINT_LENGTH } from "./pushEndpoint";

describe("isAllowedPushEndpoint", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc123",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/QG1abc",
    "https://17.push.apple.com/3/device/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
    "https://FCM.GOOGLEAPIS.COM/fcm/send/abc",
    "https://fcm.googleapis.com:443/fcm/send/abc",
  ])("accepts the push service endpoint %s", (endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    ["an internal address", "https://127.0.0.1/hook"],
    ["localhost", "https://localhost/hook"],
    ["a cloud metadata address", "https://169.254.169.254/latest/meta-data/"],
    ["a private network host", "https://10.0.0.5/internal"],
    ["an arbitrary public host", "https://attacker.example.com/collect"],
    ["plain http, even on an allowed host", "http://fcm.googleapis.com/fcm/send/abc"],
    ["a host that only ends with an allowed name", "https://evilfcm.googleapis.com.attacker.com/x"],
    ["a look-alike that contains an allowed name", "https://fcm.googleapis.com.evil.com/x"],
    ["a sub-domain trick with a missing dot", "https://notpush.apple.com.example/x"],
    ["credentials that redirect the host", "https://fcm.googleapis.com@attacker.com/x"],
    ["credentials on an allowed host", "https://user:pass@fcm.googleapis.com/x"],
    ["a custom port", "https://fcm.googleapis.com:8443/fcm/send/abc"],
    ["a non-http scheme", "file:///etc/passwd"],
    ["an empty string", ""],
    ["text that is not a URL", "not a url"],
  ])("rejects %s", (_name, endpoint) => {
    expect(isAllowedPushEndpoint(endpoint)).toBe(false);
  });

  it("rejects an endpoint longer than any real one", () => {
    expect(isAllowedPushEndpoint(`https://fcm.googleapis.com/${"a".repeat(MAX_ENDPOINT_LENGTH)}`)).toBe(false);
  });

  it("does not accept a look-alike suffix without the dot boundary", () => {
    // "xpush.apple.com" ends with "push.apple.com" but is not a sub-domain of it.
    expect(isAllowedPushEndpoint("https://xpush.apple.com/x")).toBe(false);
  });
});

describe("hasValidPushKeys", () => {
  const key = (bytes: number) => Buffer.alloc(bytes, 7).toString("base64url");

  it("accepts a 65-byte public key and a 16-byte auth secret", () => {
    expect(hasValidPushKeys({ p256dh: key(65), auth: key(16) })).toBe(true);
  });

  it("rejects keys of the wrong size", () => {
    expect(hasValidPushKeys({ p256dh: key(64), auth: key(16) })).toBe(false);
    expect(hasValidPushKeys({ p256dh: key(65), auth: key(15) })).toBe(false);
    expect(hasValidPushKeys({ p256dh: key(1000), auth: key(16) })).toBe(false);
  });

  it("rejects text that is not base64url", () => {
    expect(hasValidPushKeys({ p256dh: "not base64 !!", auth: key(16) })).toBe(false);
    expect(hasValidPushKeys({ p256dh: key(65), auth: "" })).toBe(false);
  });
});
