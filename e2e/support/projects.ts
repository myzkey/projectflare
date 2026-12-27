import { type Api, demoWorkspaceId } from "./api";

/** A date `days` from today (negative: before), as YYYY-MM-DD in the local time zone, the app's "today". */
export function dayFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** The user id of the local development user (local@example.com), for assigning tasks to "me". */
export async function myUserId(api: Api) {
  const members = await api.get<{ userId: string; email: string }[]>(`/api/workspaces/${demoWorkspaceId}/members`);
  const me = members.find((member) => member.email === "local@example.com");
  if (!me) throw new Error(`local@example.com is not a member of ${demoWorkspaceId}`);
  return me.userId;
}
