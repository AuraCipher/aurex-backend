import { getFullActivityLog } from "../../../../shared/activity-log/service";
import type { ActivityFilter } from "../../../../shared/activity-log/contract";
import { DEFAULT_LIMIT, DEFAULT_OFFSET } from "../../../../shared/activity-log/constants";

export interface AdminActivityQuery {
  limit?: number;
  offset?: number;
  userId?: number;
  eventType?: string;
  category?: ActivityFilter["category"];
  outcome?: ActivityFilter["outcome"];
  from?: string;
  to?: string;
}

export const getActivity = async (query: AdminActivityQuery) => {
  const filters: ActivityFilter = {
    ...(query.userId !== undefined ? { userId: query.userId } : {}),
    ...(query.eventType !== undefined ? { eventType: query.eventType } : {}),
    ...(query.category !== undefined ? { category: query.category } : {}),
    ...(query.outcome !== undefined ? { outcome: query.outcome } : {}),
    ...(query.from !== undefined ? { from: query.from } : {}),
    ...(query.to !== undefined ? { to: query.to } : {}),
  };

  const limit = query.limit ?? DEFAULT_LIMIT;
  const offset = query.offset ?? DEFAULT_OFFSET;

  return getFullActivityLog(filters, { limit, offset });
};
