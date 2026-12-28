import { db } from "@/shared/infrastructure/db";
import { userSummarySelect } from "./userSummarySelect";

/** Public identity of a user. */
export const userSummaryRepository = {
  findUserSummary(id: string) {
    return db.user.findUnique({
      where: { id },
      select: userSummarySelect,
    });
  },
};
