import type { NextRequest } from "next/server";
import { errorResponse } from "@/shared/presentation/http";
import { requireUserId } from "@/shared/presentation/requireUser";
import { getMessageImage } from "../../application/conversationUseCases";

/** Serve a chat message's attached image as binary with immutable caching, matching the avatar endpoint pattern. */
export async function getConversationMessageImage(
  req: NextRequest,
  context: { params: Promise<{ id: string; messageId: string }> },
) {
  const auth = await requireUserId(req);
  if (auth.response) return auth.response;

  try {
    const { id, messageId } = await context.params;
    const image = await getMessageImage(id, messageId, auth.userId);
    return new Response(new Uint8Array(image.bytes), {
      headers: {
        "Content-Type": image.contentType,
        "Content-Length": String(image.bytes.length),
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
