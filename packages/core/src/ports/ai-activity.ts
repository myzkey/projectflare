import type {
  AiActivity,
  AiActivitySettings,
  AiActivityTaskLink,
  AiLinkedTask,
  AiSession,
  AiSessionFilter,
} from "../domain/ai-activity";
import type { Clock } from "./clock";

/** How a session is known: its project, the person who runs it and the client's id for it. */
export type AiSessionKey = { projectId: string; actorUserId: string; clientSessionId: string };

/**
 * A session to write, guarded so that two reports at once cannot both apply: an insert only while no session has
 * the key, an update only while the stored sequence is still the one the decision was made on.
 */
export type AiSessionWrite =
  | { kind: "insert"; session: AiSession }
  | { kind: "update"; session: AiSession; expectedSequence: number };

export type AiActivityRepository = {
  findSession(key: AiSessionKey): Promise<AiSession | null>;
  findActivity(sessionId: string, clientActivityId: string): Promise<AiActivity | null>;
  /** A session by its own id, whatever its project. */
  getSession(id: string): Promise<AiSession | null>;
  /** How many activities the session with `key` keeps (0 without the session). */
  countActivities(key: AiSessionKey): Promise<number>;
  /**
   * Writes the session and stores the activity for the session with `key`, all or nothing (a D1 batch, a Postgres
   * transaction). `sessionWritten` is false when the guard did not hold; `activityStored` false when the session has
   * an activity with that client id already. The activity's `sessionId` is the stored session's, whatever it says.
   */
  saveReport(
    key: AiSessionKey,
    session: AiSessionWrite | null,
    activity: AiActivity | null,
  ): Promise<{ sessionWritten: boolean; activityStored: boolean }>;
  /** A project's sessions, the latest started first: a start never changes, so pages are stable. */
  listSessions(
    projectId: string,
    options: AiSessionFilter & { limit: number; before?: { startedAt: string; id: string } | null },
  ): Promise<AiSession[]>;
  /** Whether someone deleted the session with `key` (its key is kept, nothing else). */
  isDeleted(key: AiSessionKey): Promise<boolean>;
  /**
   * Deletes a project's sessions with their activities, and keeps each one's key with `deletedAt`, all or nothing:
   * the one with `sessionId`, or those of `actorUserId`, or all of them. How many sessions went back.
   */
  deleteSessions(
    target: { projectId: string; sessionId?: string; actorUserId?: string },
    deletedAt: string,
  ): Promise<number>;
  /**
   * Removes up to `limit` sessions last seen before `before`, oldest first, with their activities, and up to `limit`
   * kept keys of deleted sessions older than it. How many of each went back.
   */
  purgeBefore(before: string, limit: number): Promise<{ sessions: number; deletions: number }>;
  /** A session's activities, the latest ended first. */
  listActivities(
    sessionId: string,
    options: { limit: number; before?: { endedAt: string; id: string } | null },
  ): Promise<AiActivity[]>;
};

/** Links between activities and tasks (#99). */
export type AiActivityTaskLinkRepository = {
  /** An activity with the project of its session, or null. */
  findActivity(activityId: string): Promise<{ activity: AiActivity; projectId: string } | null>;
  findTask(taskId: string): Promise<AiLinkedTask | null>;
  /** Stores the link unless it is there: whether it was new. */
  link(link: AiActivityTaskLink): Promise<boolean>;
  /** Removes the link: whether it was there. */
  unlink(activityId: string, taskId: string): Promise<boolean>;
  /** The tasks linked to each of these activities. */
  tasksOf(activityIds: readonly string[]): Promise<{ activityId: string; task: AiLinkedTask }[]>;
  /** A task's linked activities with their sessions, the latest ended first, at most `limit`. */
  activitiesOf(taskId: string, limit: number): Promise<{ activity: AiActivity; session: AiSession }[]>;
};

export type AiActivityLinkPorts = { clock: Clock; links: AiActivityTaskLinkRepository };

export type AiActivitySettingsRepository = {
  /** The project's settings, or null when it never set them. */
  find(projectId: string): Promise<AiActivitySettings | null>;
  save(settings: AiActivitySettings): Promise<void>;
};

export type AiActivitySettingsPorts = {
  clock: Clock;
  settings: AiActivitySettingsRepository;
};

export type AiActivityUseCasePorts = {
  ids: { create(): string };
  clock: Clock;
  aiActivity: AiActivityRepository;
};

/** What a report needs: the project's sharing as well as the store. */
export type AiActivityPublishPorts = AiActivityUseCasePorts & AiActivitySettingsPorts;
