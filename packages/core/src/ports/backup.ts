import type { BackupManifest, BackupRow, BackupTableShape } from "../domain/backup";
import type { Clock } from "./clock";

/** A restore as recorded: in progress until its rows and files match its manifest, then done. */
export type RestoreRun = { id: string; status: string; manifest: BackupManifest };

/** The restores of this instance. */
export type RestoreRepository = {
  find(id: string): Promise<RestoreRun | null>;
  /** The id of the restore in progress, or null. */
  inProgress(): Promise<string | null>;
  /** Records a restore in progress, with the manifest it is checked against when it finishes. */
  start(id: string, manifest: BackupManifest, startedAt: string): Promise<void>;
  finish(id: string, finishedAt: string): Promise<void>;
};

/** The instance's content, as a backup holds it: its tables' rows and its files. */
export type BackupContentRepository = {
  /** The table of this name a backup holds, or null. */
  table(name: string): BackupTableShape | null;
  /** Whether anyone is a member of an organization. */
  hasMember(): Promise<boolean>;
  /** Removes every row of every table a backup holds (what the migrations put into a new instance). */
  clear(): Promise<void>;
  countRows(table: string): Promise<number>;
  /** Adds the rows; a row whose key is there already is left as it is. */
  insertRows(table: string, rows: BackupRow[]): Promise<void>;
  /** Sets the columns that point into the same table, of the rows with these keys. */
  setLinks(table: string, rows: { key: BackupRow; links: BackupRow }[]): Promise<void>;
  /** The files of the content (not the instance's own). */
  fileCount(): Promise<number>;
};

/** Where the content's files are stored. */
export type BackupFileStore = {
  put(key: string, body: ArrayBuffer, contentType: string | null): Promise<void>;
};

export type RestorePorts = {
  restores: RestoreRepository;
  content: BackupContentRepository;
  /** Null when the instance has no bucket. */
  files: BackupFileStore | null;
  clock: Clock;
};
