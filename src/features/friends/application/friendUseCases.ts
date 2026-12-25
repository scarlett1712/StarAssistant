import { badRequest, notFound } from "@/shared/application/errors";
import { db } from "@/shared/infrastructure/db";

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export async function getAcceptedFriendIds(userId: string): Promise<string[]> {
  const rows = await db.friendship.findMany({
    where: {
      status: "ACCEPTED",
      OR: [{ requesterId: userId }, { addresseeId: userId }],
    },
    select: { requesterId: true, addresseeId: true },
  });
  return rows.map((r) => (r.requesterId === userId ? r.addresseeId : r.requesterId));
}

export async function listFriends(userId: string) {
  const rows = await db.friendship.findMany({
    where: {
      OR: [{ requesterId: userId }, { addresseeId: userId }],
    },
    include: {
      requester: { select: { id: true, name: true, username: true, email: true, image: true } },
      addressee: { select: { id: true, name: true, username: true, email: true, image: true } },
    },
    orderBy: { updatedAt: "desc" },
  });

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

export async function searchUsers(userId: string, rawQuery: string) {
  const q = rawQuery.trim();
  if (q.length < 2) return [];

  const users = await db.user.findMany({
    where: {
      id: { not: userId },
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { username: { contains: q, mode: "insensitive" } },
        { email: { equals: q, mode: "insensitive" } },
      ],
    },
    select: { id: true, name: true, username: true, email: true, image: true },
    take: 20,
  });

  const relations = await db.friendship.findMany({
    where: {
      OR: [
        { requesterId: userId, addresseeId: { in: users.map((u) => u.id) } },
        { addresseeId: userId, requesterId: { in: users.map((u) => u.id) } },
      ],
    },
  });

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
  const target = await db.user.findUnique({ where: { id: targetUserId }, select: { id: true } });
  if (!target) throw notFound("common.notFound");

  const existing = await db.friendship.findFirst({
    where: {
      OR: [
        { requesterId: userId, addresseeId: targetUserId },
        { requesterId: targetUserId, addresseeId: userId },
      ],
    },
  });

  if (existing) {
    if (existing.status === "BLOCKED") throw badRequest("common.conflict");
    if (existing.status === "ACCEPTED") return existing;
    if (existing.addresseeId === userId) {
      return db.friendship.update({
        where: { id: existing.id },
        data: { status: "ACCEPTED" },
      });
    }
    return existing;
  }

  return db.friendship.create({
    data: { requesterId: userId, addresseeId: targetUserId, status: "PENDING" },
  });
}

export async function respondFriendRequest(
  userId: string,
  friendshipId: string,
  action: "accept" | "decline" | "block",
) {
  const rel = await db.friendship.findFirst({
    where: {
      id: friendshipId,
      OR: [{ requesterId: userId }, { addresseeId: userId }],
    },
  });
  if (!rel) throw notFound("common.notFound");

  if (action === "decline") {
    await db.friendship.delete({ where: { id: rel.id } });
    return { deleted: true };
  }
  if (action === "block") {
    return db.friendship.update({ where: { id: rel.id }, data: { status: "BLOCKED" } });
  }
  if (rel.addresseeId !== userId) throw badRequest("common.unauthorized");
  return db.friendship.update({ where: { id: rel.id }, data: { status: "ACCEPTED" } });
}

export async function removeFriendship(userId: string, friendshipId: string) {
  const rel = await db.friendship.findFirst({
    where: {
      id: friendshipId,
      OR: [{ requesterId: userId }, { addresseeId: userId }],
    },
  });
  if (!rel) throw notFound("common.notFound");
  await db.friendship.delete({ where: { id: rel.id } });
  return { deleted: true };
}
