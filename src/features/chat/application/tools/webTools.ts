import { searchWeb } from "../../infrastructure/webSearchClient";
import type { ToolHandlers } from "./toolArgs";

/** Internet search. Its results are untrusted text: see UNTRUSTED_RESULT_TOOLS in chatToolLoop. */
export const webTools = {
  async search_web({ args }) {
    const query = String(args.query || "").trim();
    if (!query) return { error: "Vui lòng cung cấp từ khóa tìm kiếm" };
    return searchWeb(query);
  },
} satisfies ToolHandlers;
