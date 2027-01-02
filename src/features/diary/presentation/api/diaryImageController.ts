import type { NextRequest } from "next/server";
import { errorResponse } from "@/shared/presentation/http";
import { requireUserId } from "@/shared/presentation/requireUser";
import { getDiaryPhotoImage as loadPhotoImage } from "../../application/diaryUseCases";

/**
 * Stream one diary photo as an image. List endpoints no longer include the base64 data, so <img src> points here.
 * The owner check lives in the use case, and the response is private so shared caches never keep someone's photo.
 */
export async function getDiaryPhotoImage(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUserId(req);
  if (auth.response) return auth.response;

  try {
    const { id } = await context.params;
    const image = await loadPhotoImage(auth.userId, id);
    return new Response(new Uint8Array(image.bytes), {
      headers: {
        "Content-Type": image.contentType,
        "Content-Length": String(image.bytes.length),
        // Short private cache so revoking photo share permissions takes effect promptly.
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error, "diary.loadFailed");
  }
}
