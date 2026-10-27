import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";
import { waitForBuild, type BuildWatcher } from "../src/commands/macos";

it("waits for a successful watch build instead of using an existing bundle", async () => {
  const watcher = new EventEmitter() as EventEmitter & BuildWatcher;
  const ready = vi.fn();
  const pending = waitForBuild(watcher, new AbortController().signal).then(
    ready,
  );
  watcher.emit("event", { code: "BUNDLE_END" });
  await Promise.resolve();
  expect(ready).not.toHaveBeenCalled();
  watcher.emit("event", { code: "END" });
  await pending;
  expect(ready).toHaveBeenCalledOnce();
});

it("rejects initial build errors and allows shutdown before the first successful build", async () => {
  const watcher = new EventEmitter() as EventEmitter & BuildWatcher;
  const pending = waitForBuild(watcher, new AbortController().signal);
  watcher.emit("event", { code: "ERROR", error: Error("invalid source") });
  await expect(pending).rejects.toThrow("invalid source");
  const controller = new AbortController();
  const aborted = waitForBuild(
    new EventEmitter() as EventEmitter & BuildWatcher,
    controller.signal,
  );
  controller.abort();
  await expect(aborted).rejects.toThrow("Development stopped");
});
