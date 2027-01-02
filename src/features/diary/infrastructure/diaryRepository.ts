import { db } from "@/shared/infrastructure/db";

const photoInclude = {
  meal: {
    select: {
      id: true,
      mealName: true,
      grams: true,
      calories: true,
      note: true,
      eatenAt: true,
    },
  },
  transaction: {
    select: {
      id: true,
      amount: true,
      type: true,
      note: true,
      occurredAt: true,
      category: {
        select: { id: true, name: true, color: true },
      },
    },
  },
} as const;

/** The image is served by its own endpoint. Keeping it out of list responses keeps them small. */
const withoutImage = { imageData: true } as const;

export const diaryRepository = {
  findMonthPhotos(userId: string, monthPrefix: string) {
    return db.diaryPhoto.findMany({
      where: { userId, dateKey: { startsWith: `${monthPrefix}-` } },
      include: photoInclude,
      omit: withoutImage,
      orderBy: { takenAt: "desc" },
    });
  },

  /** The stored image of one photo, only if the viewer owns it or it is currently shared with them. */
  async findPhotoImage(viewerId: string, id: string) {
    const friendships = await db.friendship.findMany({
      where: {
        status: "ACCEPTED",
        OR: [{ requesterId: viewerId }, { addresseeId: viewerId }],
      },
      select: { requesterId: true, addresseeId: true },
    });
    const friendIds = friendships.map((r) => (r.requesterId === viewerId ? r.addresseeId : r.requesterId));

    return db.diaryPhoto.findFirst({
      where: {
        id,
        OR: [
          { userId: viewerId },
          { visibility: "PUBLIC" },
          ...(friendIds.length > 0
            ? [
                { userId: { in: friendIds }, visibility: "FRIENDS" as const },
                { userId: { in: friendIds }, visibility: "CUSTOM" as const, audiences: { some: { userId: viewerId } } },
              ]
            : []),
        ],
      },
      select: { imageData: true, updatedAt: true },
    });
  },

  async findMonthJournalKeys(userId: string, monthPrefix: string): Promise<string[]> {
    const entries = await db.diaryEntry.findMany({
      where: {
        userId,
        dateKey: { startsWith: `${monthPrefix}-` },
        content: { not: "" },
      },
      select: { dateKey: true },
    });
    return entries.map((e) => e.dateKey);
  },

  findEntry(userId: string, dateKey: string) {
    return db.diaryEntry.findUnique({
      where: { userId_dateKey: { userId, dateKey } },
    });
  },

  findDayPhotos(userId: string, dateKey: string) {
    return db.diaryPhoto.findMany({
      where: { userId, dateKey },
      include: photoInclude,
      omit: withoutImage,
      orderBy: { takenAt: "desc" },
    });
  },

  upsertEntry(userId: string, dateKey: string, content: string, mood: string | null) {
    return db.diaryEntry.upsert({
      where: { userId_dateKey: { userId, dateKey } },
      update: { content, mood },
      create: { userId, dateKey, content, mood },
    });
  },

  findMealOwned(userId: string, id: string) {
    return db.mealEntry.findFirst({ where: { id, userId }, select: { id: true } });
  },

  findTransactionOwned(userId: string, id: string) {
    return db.budgetTransaction.findFirst({ where: { id, userId }, select: { id: true } });
  },

  createPhoto(
    userId: string,
    data: {
      dateKey: string;
      takenAt: Date;
      imageData: string;
      caption: string | null;
      mealId: string | null;
      transactionId: string | null;
    },
  ) {
    return db.diaryPhoto.create({
      data: { userId, ...data },
      include: photoInclude,
      omit: withoutImage,
    });
  },

  async updatePhoto(
    userId: string,
    id: string,
    data: { caption?: string | null; mealId?: string | null; transactionId?: string | null },
  ) {
    // The owner is part of the write's own condition, so it cannot touch someone else's photo even if the id is
    // known. updateMany does not return the row, so read it back with the same owner check.
    const { count } = await db.diaryPhoto.updateMany({ where: { id, userId }, data });
    if (count === 0) return null;
    return db.diaryPhoto.findFirst({ where: { id, userId }, include: photoInclude, omit: withoutImage });
  },

  findPhotoForDelete(userId: string, id: string) {
    return db.diaryPhoto.findFirst({
      where: { id, userId },
      select: { id: true, mealId: true, transactionId: true },
    });
  },

  async deletePhoto(userId: string, id: string) {
    const result = await db.diaryPhoto.deleteMany({ where: { id, userId } });
    return result.count > 0;
  },
};
