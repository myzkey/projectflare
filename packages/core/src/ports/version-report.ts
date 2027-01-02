import type {
  InstanceId,
  VersionReportDestination,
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
};
