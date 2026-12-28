import { withUser } from "@/shared/presentation/http";
import { getSocialBadge } from "../../application/socialBadgeUseCases";

export const GET = withUser((_req, userId) => getSocialBadge(userId));
