import { badRequest, notFound } from "@/shared/application/errors";
import { ROUTES } from "@/shared/config/routes";
import { USER_EVENTS } from "@/shared/config/userEvents";
import { finishInBackground } from "@/shared/infrastructure/backgroundTask";
import { sendUserEvent } from "@/shared/infrastructure/userEvents";
import { sendPushToUser } from "@/shared/infrastructure/webpush";
import { friendRepository } from "../infrastructure/friendRepository";

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export async function getAcceptedFriendIds(userId: string): Promise<string[]> {
  const rows = await friendRepository.findAcceptedFriendships(userId);
  return rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId));
}

export async function listFriends(userId: string) {
  const rows = await friendRepository.findAllFriendships(userId);

  const friends: {
    friendshipId: string;
    id: string;
    name: string | null;
    username: string | null;
    email: string;
    image: string | null;
  }[] = [];
  const incoming: typeof friends = [];
  const outgoing: typeof friends = [];

  for (const r of rows) {
    const isRequester = r.requesterId === userId;
    const other = isRequester ? r.addressee : r.requester;
    const item = {
      friendshipId: r.id,
      id: other.id,
      name: other.name,
      username: other.username,
      email: r.status === "ACCEPTED" ? other.email : maskEmail(other.email),
      image: other.image,
    };
    if (r.status === "ACCEPTED") friends.push(item);
    else if (r.status === "PENDING") {
      if (isRequester) outgoing.push(item);
      else incoming.push(item);
    }
  }

  return { friends, incoming, outgoing };
}

/** Friend requests waiting for the user's answer. */
export function countIncomingRequests(userId: string): Promise<number> {
  return friendRepository.countIncomingRequests(userId);
}

export async function searchUsers(userId: string, rawQuery: string) {
  const q = rawQuery.trim();
  if (q.length < 2) return [];

  const users = await friendRepository.searchUsers(userId, q);
  const relations = await friendRepository.findRelationsWithUsers(
    userId,
    users.map((u) => u.id),
  );

  const relMap = new Map<string, { id: string; status: string; isRequester: boolean }>();
  for (const r of relations) {
    const otherId = r.requesterId === userId ? r.addresseeId : r.requesterId;
    relMap.set(otherId, { id: r.id, status: r.status, isRequester: r.requesterId === userId });
  }

  return users
    .filter((u) => relMap.get(u.id)?.status !== "BLOCKED")
    .map((u) => {
      const rel = relMap.get(u.id);
      return {
        id: u.id,
        name: u.name,
        username: u.username,
        email: rel?.status === "ACCEPTED" ? u.email : maskEmail(u.email),
        image: u.image,
        friendshipId: rel?.id ?? null,
        relationStatus: rel?.status ?? "NONE",
        direction: rel ? (rel.isRequester ? "OUTGOING" : "INCOMING") : null,
      };
    });
}

export async function sendFriendRequest(userId: string, targetUserId: string) {
  if (!targetUserId || targetUserId === userId) {
    throw badRequest("common.invalidData");
  }
  const [target, existing] = await Promise.all([
    friendRepository.findUserById(targetUserId),
    friendRepository.findBetween(userId, targetUserId),
  ]);
  if (!target) throw notFound("common.notFound");

  if (existing) {
    if (existing.status === "BLOCKED") throw badRequest("common.conflict");
    if (existing.status === "ACCEPTED") return existing;
    if (existing.addresseeId === userId) {
      return friendRepository.updateStatus(existing.id, "ACCEPTED");
    }
    return existing;
  }

  const created = await friendRepository.createPending(userId, targetUserId);
  finishInBackground(sendUserEvent([targetUserId], USER_EVENTS.badgeChanged));
  finishInBackground(
    friendRepository.findUserById(userId).then((sender) => {
      const senderName = sender?.name || sender?.username || "Ai đó";
      return sendPushToUser(targetUserId, {
        title: "Lời mời kết bạn mới",
        body: `${senderName} đã gửi lời mời kết bạn cho bạn`,
        tag: `friend-${created.id}`,
        data: { url: ROUTES.friends },
      });
    }),
  );
  return created;
}

export async function respondFriendRequest(
  userId: string,
  friendshipId: string,
  action: "accept" | "decline" | "block",
) {
  const rel = await friendRepository.findOwnedById(friendshipId, userId);
  if (!rel) throw notFound("common.notFound");

  if (action === "decline") {
    if (rel.status === "BLOCKED" && rel.blockedById !== userId) {
      throw badRequest("common.unauthorized");
    }
    await friendRepository.deleteAndRevoke(rel.id, rel.requesterId, rel.addresseeId);
    return { deleted: true };
  }
  if (action === "block") {
    if (rel.status === "BLOCKED" && rel.blockedById && rel.blockedById !== userId) {
      throw badRequest("common.unauthorized");
    }
    return friendRepository.blockAndRevoke(rel.id, rel.requesterId, rel.addresseeId, userId);
  }
  // Accepting is only valid for a pending request addressed to the current user.
  if (rel.status !== "PENDING" || rel.addresseeId !== userId) {
    throw badRequest("common.unauthorized");
  }
  return friendRepository.updateStatus(rel.id, "ACCEPTED", null);
}

export async function removeFriendship(userId: string, friendshipId: string) {
  const rel = await friendRepository.findOwnedById(friendshipId, userId);
  if (!rel) throw notFound("common.notFound");
  if (rel.status === "BLOCKED" && rel.blockedById !== userId) {
    throw badRequest("common.unauthorized");
  }
  await friendRepository.deleteAndRevoke(rel.id, rel.requesterId, rel.addresseeId);
  return { deleted: true };
}
