import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

vi.mock("@/shared/presentation/requireUser", () => ({ requireUserId: vi.fn(async () => ({ userId: "me", response: null })) }));
vi.mock("@/features/water/application/waterUseCases", () => ({ setWaterGoal: vi.fn() }));
vi.mock("../../infrastructure/profileRepository", () => ({
  profileRepository: { findAvatar: vi.fn(), findProfile: vi.fn(async () => ({ id: "profile-row" })), findUserIdentity: vi.fn() },
}));

import { toAvatarUrl } from "@/shared/presentation/avatarUrls";
import { profileRepository } from "../../infrastructure/profileRepository";
import { getUserAvatar } from "./avatarController";
import { GET as getProfile } from "./profileController";

const picture = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]).toString("base64")}`;
const load = (path: string) =>
  getUserAvatar(new NextRequest(`http://app.test${path}`), { params: Promise.resolve({ id: "u1" }) });

it("serves the picture and lets the browser keep the current version for good", async () => {
  vi.mocked(profileRepository.findAvatar).mockResolvedValue(picture);
  const response = await load(toAvatarUrl("u1", picture) as string);
  expect(response.headers.get("Content-Type")).toBe("image/jpeg");
  expect(response.headers.get("Cache-Control")).toContain("immutable");
  expect((await response.arrayBuffer()).byteLength).toBe(6);
});

it("does not pin the picture under an outdated address", async () => {
  vi.mocked(profileRepository.findAvatar).mockResolvedValue(picture);
  expect((await load("/api/users/u1/avatar?v=old")).headers.get("Cache-Control")).toBe("private, no-cache");
});

it("returns 404 without an avatar", async () => {
  vi.mocked(profileRepository.findAvatar).mockResolvedValue(null);
  expect((await load("/api/users/u1/avatar?v=x")).status).toBe(404);
});

it("sends the profile's avatar as an address to the web and embedded to the mobile app", async () => {
  vi.mocked(profileRepository.findUserIdentity).mockResolvedValue({ name: "An", image: picture, email: "a@b.c" });
  const profileFor = async (headers: HeadersInit) => (await getProfile(new NextRequest("http://app.test/api/profile", { headers }))).json();
  expect((await profileFor({})).image).toBe(toAvatarUrl("me", picture));
  expect((await profileFor({ authorization: "Bearer token" })).image).toBe(picture);
});
