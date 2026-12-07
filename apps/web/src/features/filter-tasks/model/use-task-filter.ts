import { parseAsStringLiteral, useQueryState } from "nuqs";
import { taskFilters } from "@/entities/task";

/** The task filter, kept in the URL (?filter=). */
export function useTaskFilter() {
  return useQueryState("filter", parseAsStringLiteral(taskFilters).withDefault("all"));
}
