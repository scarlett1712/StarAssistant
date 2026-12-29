import { withUser } from "@/shared/presentation/http";
import { announceTyping } from "../../application/conversationUseCases";
import { pathParamAfter } from "./requestParams";

export const POST = withUser((req, userId) => announceTyping(pathParamAfter(req.url, "conversations"), userId));
