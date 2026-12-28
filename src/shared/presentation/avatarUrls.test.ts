import { describe, expect, it } from "vitest";
import { toAvatarUrl, wantsEmbeddedAvatars, withAvatarUrls } from "./avatarUrls";

const picture = "data:image/jpeg;base64,/9j/4AAQ";

describe("withAvatarUrls", () => {
  it("replaces embedded avatars at any depth and leaves everything else alone", () => {
    const createdAt = new Date(0);
    const result = withAvatarUrls([{ id: "c1", createdAt, members: [{ user: { id: "u1", image: picture } }, { user: { id: "u2", image: null } }] }]);
    expect(result).toEqual([
      { id: "c1", createdAt, members: [{ user: { id: "u1", image: toAvatarUrl("u1", picture) } }, { user: { id: "u2", image: null } }] },
    ]);
    expect(JSON.stringify(result)).not.toContain("base64");
  });

  it("gives a changed picture a new address", () => {
    expect(toAvatarUrl("u1", picture)).toMatch(/^\/api\/users\/u1\/avatar\?v=[0-9a-f]{16}$/);
    expect(toAvatarUrl("u1", `${picture}AAAA`)).not.toBe(toAvatarUrl("u1", picture));
  });

  it("keeps values that are not embedded pictures", () => {
    expect(toAvatarUrl("u1", null)).toBeNull();
    expect(toAvatarUrl("u1", undefined)).toBeUndefined();
    expect(toAvatarUrl("u1", "https://example.com/a.png")).toBe("https://example.com/a.png");
  });
});

it("recognizes the mobile app by its bearer token", () => {
  expect(wantsEmbeddedAvatars(new Request("http://app.test", { headers: { authorization: "Bearer x" } }))).toBe(true);
  expect(wantsEmbeddedAvatars(new Request("http://app.test"))).toBe(false);
});
