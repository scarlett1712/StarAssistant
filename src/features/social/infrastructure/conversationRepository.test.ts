import { expect, it, vi } from "vitest";

const stored = Array.from({ length: 200 }, (_, index) => ({ seq: index + 1 }));

vi.mock("@/shared/infrastructure/db", () => ({
  db: {
    message: {
      findMany: vi.fn(async ({ where, orderBy, take }: { where: { seq?: { gt?: number; lt?: number } }; orderBy: { seq: "asc" | "desc" }; take: number }) => {
        const { gt = 0, lt = Infinity } = where.seq ?? {};
        const matching = stored.filter(({ seq }) => seq > gt && seq < lt);
        return (orderBy.seq === "asc" ? matching : matching.reverse()).slice(0, take);
      }),
    },
  },
}));

import { conversationRepository } from "./conversationRepository";

const load = async (range: Parameters<typeof conversationRepository.listConversationMessages>[1]) => {
  const messages = await conversationRepository.listConversationMessages("c1", range);
  return [messages.length, messages[0]?.seq, messages.at(-1)?.seq];
};

it("trả các tin mới nhất theo thứ tự cũ đến mới khi cuộc trò chuyện dài hơn giới hạn", async () => {
  expect(await load({ take: 150 })).toEqual([150, 51, 200]);
});

it("trả các tin ngay sau hoặc ngay trước một số thứ tự", async () => {
  expect(await load({ after: 195, take: 150 })).toEqual([5, 196, 200]);
  expect(await load({ after: 10, take: 20 })).toEqual([20, 11, 30]);
  expect(await load({ before: 51, take: 20 })).toEqual([20, 31, 50]);
  expect(await load({ after: 200, take: 20 })).toEqual([0, undefined, undefined]);
});
