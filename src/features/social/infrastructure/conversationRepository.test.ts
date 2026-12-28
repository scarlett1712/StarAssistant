import { expect, it, vi } from "vitest";

const stored = Array.from({ length: 200 }, (_, index) => ({ id: index + 1, createdAt: new Date(index * 1000) }));

vi.mock("@/shared/infrastructure/db", () => ({
  db: {
    message: {
      findMany: vi.fn(async ({ orderBy, take }: { orderBy: { createdAt: "asc" | "desc" }; take: number }) =>
        (orderBy.createdAt === "asc" ? [...stored] : [...stored].reverse()).slice(0, take),
      ),
    },
  },
}));

import { conversationRepository } from "./conversationRepository";

it("trả các tin mới nhất theo thứ tự cũ đến mới khi cuộc trò chuyện dài hơn giới hạn", async () => {
  const messages = await conversationRepository.listConversationMessages("c1", 150);
  expect(messages).toHaveLength(150);
  expect(messages[0].id).toBe(51);
  expect(messages.at(-1)?.id).toBe(200);
});
