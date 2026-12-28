import { expect, it } from "vitest";
import { userTopic } from "./userEvents";

const DAY = 24 * 60 * 60 * 1000;

it("gives each person a different topic that does not reveal who they are", () => {
  expect(userTopic("u1", 0).topic).not.toBe(userTopic("u2", 0).topic);
  expect(userTopic("u1", 0).topic).toMatch(/^user:[\w-]{43}$/);
});

it("changes the topic every day and says when", () => {
  expect(userTopic("u1", DAY - 1)).toEqual({ topic: userTopic("u1", 0).topic, expiresInMs: 1 });
  expect(userTopic("u1", DAY).topic).not.toBe(userTopic("u1", 0).topic);
});
