import { financeTools } from "./tools/financeTools";
import { healthTools } from "./tools/healthTools";
import { scheduleTools } from "./tools/scheduleTools";
import type { ToolArgs, ToolHandlers } from "./tools/toolArgs";
import { webTools } from "./tools/webTools";

export type { ToolArgs } from "./tools/toolArgs";

/** Every tool the LLM can call, by name. The definitions sent to the LLM are in chatTools. */
const handlers: ToolHandlers = { ...healthTools, ...scheduleTools, ...financeTools, ...webTools };

/**
 * Execute a tool requested by the LLM. Writes go through the owning feature's use case.
 * Chat-specific reads use the read model in chatRepository.
 */
export async function executeChatTool(name: string, args: ToolArgs, userId: string, sessionId: string) {
  // hasOwn, so a name such as "toString" does not reach a method inherited from Object.
  if (!Object.hasOwn(handlers, name)) return { error: `Công cụ ${name} không tồn tại` };
  return handlers[name]({ args, userId, sessionId });
}
