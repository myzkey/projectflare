import type {
  InstanceId,
  VersionReportAnswer,
  VersionReportDestination,
  VersionReportPayload,
  VersionReportResult,
  VersionReportRunning,
  VersionReportState,
} from "../domain/version-report";
import type { AuditLog } from "./audit";
import type { Clock } from "./clock";

/** The one record of the version report (instance_version_report). */
export type VersionReportRepository = {
  /** Null: nobody chose yet. */
  find(): Promise<VersionReportState | null>;
  /**
   * Records the admin's choice and when the next report is due (null for off). `instanceId` is stored only when
   * the record has none yet, so two admins who say yes at the same moment end with one id; null stores none.
   */
  saveChoice(input: {
    enabled: boolean;
    decidedAt: string;
    instanceId: InstanceId | null;
    nextSendAt: string | null;
  }): Promise<void>;
  /** Replaces the id of a record that has one; does nothing otherwise. */
  replaceInstanceId(instanceId: InstanceId, createdAt: string): Promise<void>;
  /**
   * Takes the report that is due for this run: moves its time from `seen` (what this run read; null for none) to
   * `until`, only while the choice is "on" and the time is still `seen`. False when another run took it first, or
   * the report was switched off: then this run sends nothing.
   */
  claim(seen: string | null, until: string): Promise<boolean>;
  /**
   * Records how the attempt ended and when the next is due, only while the record still holds this run's `claim`
   * (a report switched off meanwhile stays off and unscheduled).
   */
  finish(
    claim: string,
    outcome: { attemptAt: string; result: VersionReportResult; nextSendAt: string; failures: number },
  ): Promise<void>;
};

export type VersionReportPorts = {
  reports: VersionReportRepository;
  /** The running Worker's version, build, kind of database and channel, as its variables hold them. */
  running: VersionReportRunning;
  /** Where the report goes, from VERSION_REPORT_URL: there is no default. */
  destination: VersionReportDestination;
  /** True when the installation set VERSION_REPORT to off: nothing is sent, whatever was chosen. */
  forcedOff: boolean;
  /** True on an instance a control plane runs: it is known there, and never reports here. */
  managed: boolean;
  audit: AuditLog;
  clock: Clock;
  ids: {
    /** A new random UUID (version 4), from the platform's generator: derived from nothing. */
    instanceId(): string;
    operationId(): string;
  };
  /** A random number from 0 (included) to 1 (excluded). */
  random(): number;
  /**
   * POSTs the body to the destination and gives the answer's status and Retry-After. It follows no redirect (a 3xx
   * is the answer), waits at most `timeoutMs`, and throws when there is no answer.
   */
  send(url: string, payload: VersionReportPayload, timeoutMs: number): Promise<VersionReportAnswer>;
  wait(ms: number): Promise<void>;
};
