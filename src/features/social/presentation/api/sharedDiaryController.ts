import { readJson, withUser } from "@/shared/presentation/http";
import { getDiaryFeed, sharePhoto } from "../../application/sharedDiaryUseCases";
import { sharePhotoSchema } from "../../application/socialSchemas";

const DEFAULT_FEED_LIMIT = 40;
const MAX_FEED_LIMIT = 100;

function feedLimit(url: string): number {
  const limit = Number(new URL(url).searchParams.get("limit") || DEFAULT_FEED_LIMIT);
  return Number.isFinite(limit) && limit > 0 ? Math.min(limit, MAX_FEED_LIMIT) : DEFAULT_FEED_LIMIT;
}

export const getFeed = withUser((req, userId) => getDiaryFeed(userId, feedLimit(req.url)), { avatarUrls: true });

export const patchPhotoShare = withUser(async (req, userId) =>
  sharePhoto(userId, sharePhotoSchema.parse(await readJson(req))),
);
