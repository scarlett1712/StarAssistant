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

  updateStatus(id: string, status: "ACCEPTED" | "BLOCKED") {
    return db.friendship.update({ where: { id }, data: { status } });
  },

  deleteById(id: string) {
    return db.friendship.delete({ where: { id } });
  },
};
