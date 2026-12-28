import type { NextRequest } from "next/server";
import { avatarVersion } from "@/shared/presentation/avatarUrls";
import { errorResponse } from "@/shared/presentation/http";
import { requireUserId } from "@/shared/presentation/requireUser";
import { getAvatar } from "../../application/profileUseCases";

/** Serve one user's avatar as an image. Lists only carry its address, so the browser downloads each picture once. */
export async function getUserAvatar(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUserId(req);
  if (auth.response) return auth.response;

  try {
    const { id } = await context.params;
    const { dataUrl, image } = await getAvatar(id);
    // An outdated address must not pin the current picture under the old version.
    const isCurrent = new URL(req.url).searchParams.get("v") === avatarVersion(dataUrl);
    return new Response(new Uint8Array(image.bytes), {
      headers: {
        "Content-Type": image.contentType,
        "Content-Length": String(image.bytes.length),
        "Cache-Control": isCurrent ? "private, max-age=31536000, immutable" : "private, no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
