/** Runs in every test file before its own hooks (vitest.config.ts setupFiles). */
import { afterAll, afterEach, beforeEach } from "vitest";
import { fileFinished, testFinished, testStarted } from "./open-databases";

beforeEach(() => testStarted());
afterEach(() => testFinished());
afterAll(() => fileFinished());
