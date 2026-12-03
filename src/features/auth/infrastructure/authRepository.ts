import { db } from "@/shared/infrastructure/db";

/** A stored reset code after one guess was spent against it. */
export interface ConsumedOtp {
  identifier: string;
  token: string;
  /** Failed guesses so far, including the one just spent. */
  attempts: number;
  expires: Date;
}

export const authRepository = {
  findUserById(id: string) {
    return db.user.findUnique({ where: { id } });
  },

  findUserByEmail(email: string) {
    return db.user.findUnique({ where: { email } });
  },

  findUserWithProfileByEmail(email: string) {
    return db.user.findUnique({ where: { email }, include: { profile: true } });
  },

  createUser(data: { email: string; passwordHash: string; name: string | null }) {
    return db.user.create({ data: { ...data, role: "USER" } });
  },

  /** Change the password and increment tokenVersion to revoke existing web sessions. */
  async updatePassword(userId: string, passwordHash: string) {
    await db.user.update({
      where: { id: userId },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
  },

  findLatestOtp(email: string) {
    return db.verificationToken.findFirst({
      where: { identifier: email },
      orderBy: { expires: "desc" },
    });
  },

  /** Remove previous codes for this email and store the new code with zero attempts. */
  async replaceOtp(email: string, token: string, expires: Date) {
    await db.$transaction([
      db.verificationToken.deleteMany({ where: { identifier: email } }),
      db.verificationToken.create({ data: { identifier: email, token, attempts: 0, expires } }),
    ]);
  },

  async deleteOtps(email: string) {
    await db.verificationToken.deleteMany({ where: { identifier: email } });
  },

  /**
   * Spend one guess against the newest code for this email, in a single atomic statement, and return that code.
   *
   * Reading the attempt count, comparing and only then incrementing lets parallel requests all read the same count and
   * all get a guess, so the limit of 5 could be exceeded many times over. Here the database increments the counter and
   * refuses once it has reached `maxAttempts`: of any number of simultaneous requests, at most `maxAttempts` receive
   * a row back. Returns null when the code is missing or the limit has already been used up.
   *
   * `attempts` in the returned row is the count including this guess.
   */
  async consumeOtpAttempt(email: string, maxAttempts: number): Promise<ConsumedOtp | null> {
    const rows = await db.$queryRaw<ConsumedOtp[]>`
      UPDATE "VerificationToken"
      SET "attempts" = "attempts" + 1
      WHERE "identifier" = ${email}
        AND "token" = (
          SELECT "token" FROM "VerificationToken" WHERE "identifier" = ${email} ORDER BY "expires" DESC LIMIT 1
        )
        AND "attempts" < ${maxAttempts}
      RETURNING "identifier", "token", "attempts", "expires"
    `;
    return rows[0] ?? null;
  },

  /** Set the new password, revoke existing sessions and invalidate the used OTP in one transaction. */
  async resetPasswordByEmail(email: string, passwordHash: string) {
    await db.$transaction([
      db.user.update({
        where: { email },
        data: { passwordHash, tokenVersion: { increment: 1 } },
      }),
      db.verificationToken.deleteMany({ where: { identifier: email } }),
    ]);
  },
};
