import { db } from "@/shared/infrastructure/db";

export const friendRepository = {
  findAcceptedFriendships(userId: string) {
    return db.friendship.findMany({
      where: {
        status: "ACCEPTED",
        OR: [{ requesterId: userId }, { addresseeId: userId }],
      },
      select: { requesterId: true, addresseeId: true },
    });
  },

  findAllFriendships(userId: string) {
    return db.friendship.findMany({
      where: { OR: [{ requesterId: userId }, { addresseeId: userId }] },
      include: {
        requester: { select: { id: true, name: true, username: true, email: true, image: true } },
        addressee: { select: { id: true, name: true, username: true, email: true, image: true } },
      },
      orderBy: { updatedAt: "desc" },
    });
  },

  countIncomingRequests(userId: string) {
    return db.friendship.count({ where: { addresseeId: userId, status: "PENDING" } });
  },

  searchUsers(excludeUserId: string, q: string) {
    return db.user.findMany({
      where: {
        id: { not: excludeUserId },
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { username: { contains: q, mode: "insensitive" } },
          { email: { equals: q, mode: "insensitive" } },
        ],
      },
      select: { id: true, name: true, username: true, email: true, image: true },
      take: 20,
    });
  },

  findRelationsWithUsers(userId: string, targetIds: string[]) {
    return db.friendship.findMany({
      where: {
        OR: [
          { requesterId: userId, addresseeId: { in: targetIds } },
          { addresseeId: userId, requesterId: { in: targetIds } },
        ],
      },
    });
  },

  findUserById(id: string) {
    return db.user.findUnique({ where: { id }, select: { id: true, name: true, username: true } });
  },

  findBetween(userId: string, targetUserId: string) {
    return db.friendship.findFirst({
      where: {
        OR: [
          { requesterId: userId, addresseeId: targetUserId },
          { requesterId: targetUserId, addresseeId: userId },
        ],
      },
    });
  },

  createPending(requesterId: string, addresseeId: string) {
    return db.friendship.create({ data: { requesterId, addresseeId, status: "PENDING" } });
  },

  findOwnedById(friendshipId: string, userId: string) {
    return db.friendship.findFirst({
      where: { id: friendshipId, OR: [{ requesterId: userId }, { addresseeId: userId }] },
    });
  },

  updateStatus(id: string, status: "ACCEPTED" | "BLOCKED", blockedById: string | null = null) {
    return db.friendship.update({ where: { id }, data: { status, blockedById } });
  },

  /** Block a friendship and revoke two-way photo audiences and calendar share rules in one transaction. */
  blockAndRevoke(id: string, userA: string, userB: string, blockedById: string) {
    return db.$transaction(async (tx) => {
      await revokeMutualSharing(tx, userA, userB);
      return tx.friendship.update({ where: { id }, data: { status: "BLOCKED", blockedById } });
    });
  },

  /** Delete a friendship and revoke two-way photo audiences and calendar share rules in one transaction. */
  deleteAndRevoke(id: string, userA: string, userB: string) {
    return db.$transaction(async (tx) => {
      await revokeMutualSharing(tx, userA, userB);
      return tx.friendship.delete({ where: { id } });
    });
  },

  deleteById(id: string) {
    return db.friendship.delete({ where: { id } });
  },
};

type DbTx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

async function revokeMutualSharing(tx: DbTx, userA: string, userB: string) {
  await Promise.all([
    tx.calendarShareRule.deleteMany({
      where: {
        OR: [
          { ownerId: userA, viewerId: userB },
          { ownerId: userB, viewerId: userA },
        ],
      },
    }),
    tx.diaryPhotoAudience.deleteMany({
      where: {
        OR: [
          { userId: userB, photo: { userId: userA } },
          { userId: userA, photo: { userId: userB } },
        ],
      },
    }),
  ]);
}
