import { postChatCompletion } from "@/shared/infrastructure/llmGateway";
import { CHAT_TOOLS } from "../application/chatTools";
import type { ChatCompletionPort, LlmResponse } from "../application/chatCompletionPort";

const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-flash-latest"];
/** Enough for a long answer, small enough to cap the cost of a single model call. */
const MAX_REPLY_TOKENS = 1500;

/** Chat LLM adapter. Include tool definitions and propagate OpenClaw errors so the chat can display its busy reply. */
export const chatCompletionClient: ChatCompletionPort = {
  async complete(messages) {
    const res = await postChatCompletion({
      geminiModels: GEMINI_MODELS,
      // max_tokens bounds the cost of one reply. Without it a model that "thinks" at length is billed for all of it.
      payload: { messages, tools: CHAT_TOOLS, temperature: 0.3, max_tokens: MAX_REPLY_TOKENS },
      logLabel: "call",
    });
    if (!res.ok) {
      throw new Error(`OpenClaw responded with status ${res.status}: ${await res.text()}`);
    }
    return (await res.json()) as LlmResponse;
  },
};
