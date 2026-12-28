import { toAvatarUrl, wantsEmbeddedAvatars } from "@/shared/presentation/avatarUrls";
import { readJson, withUser } from "@/shared/presentation/http";
import { updateProfileSchema } from "../../application/profileSchemas";
import { getProfile, updateProfile } from "../../application/profileUseCases";

export const GET = withUser(async (req, userId) => {
  const profile = await getProfile(userId);
  // The id here belongs to the profile row, not the user, so the avatarUrls option would build a wrong address.
  return wantsEmbeddedAvatars(req) ? profile : { ...profile, image: toAvatarUrl(userId, profile.image) };
});

export const POST = withUser(async (req, userId) => updateProfile(userId, updateProfileSchema.parse(await readJson(req))));
