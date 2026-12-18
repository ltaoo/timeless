import { describe, expect, it, vi } from "vitest";

import {
  DependencyContainer,
  createDependencyContainer,
} from "@/dependency-container";

describe("DependencyContainer", () => {
  it("creates a container from a definitions map and injects flattened deps", () => {
    const app = { tip: vi.fn() };
    const history = { push: vi.fn() };
    const deps = createDependencyContainer({ app, history });

    expect(deps).toBeInstanceOf(DependencyContainer);
    expect(deps.has("app")).toBe(true);
    expect(deps.has("missing")).toBe(false);
    expect(deps.resolve("app")).toBe(app);
    expect(deps.inject()).toEqual({ app, history });
  });

  it("supports factory dependencies with lazy resolution and caching", () => {
    let created = 0;
    type Deps = { base: number; doubled: number };
    const deps = new DependencyContainer<Deps>({ base: 2 });
    deps.factory("doubled", (container) => {
      created += 1;
      return container.resolve("base") * 2;
    });

    expect(created).toBe(0);
    expect(deps.resolve("doubled")).toBe(4);
    expect(deps.resolve("doubled")).toBe(4);
    expect(created).toBe(1);
  });

  it("reports missing and circular dependencies", () => {
    type Deps = { a: unknown; b: unknown };
    const deps = new DependencyContainer<Deps>({});
    expect(() => deps.resolve("a")).toThrow("未注册依赖");

    deps.factory("a", (container) => container.resolve("b"));
    deps.factory("b", (container) => container.resolve("a"));
    expect(() => deps.resolve("a")).toThrow("循环依赖");
  });

  it("replaces factory dependencies when providing a value", () => {
    const deps = new DependencyContainer<{ value: number }>();
    const factory = vi.fn(() => 1);
    deps.factory("value", factory);
    deps.provide("value", 2);

    expect(deps.resolve("value")).toBe(2);
    expect(factory).not.toHaveBeenCalled();
  });

  it("supports async lazy dependencies with caching and concurrent sharing", async () => {
    let loaded = 0;
    type Deps = { base: number };
    type AsyncDeps = { player: string };
    const deps = new DependencyContainer<Deps, AsyncDeps>({ base: 1 });
    deps.lazy("player", async (container) => {
      loaded += 1;
      await Promise.resolve();
      return `player-${container.resolve("base")}`;
    });

    expect(deps.has("player")).toBe(true);
    expect(deps.keys()).toEqual(["base"]);
    expect(deps.asyncKeys()).toEqual(["player"]);
    expect(deps.inject()).toEqual({ base: 1 });
    expect(loaded).toBe(0);
    expect(() => deps.resolve("player" as never)).toThrow("异步依赖");

    const [first, second] = await Promise.all([
      deps.resolveAsync("player"),
      deps.resolveAsync("player"),
    ]);
    expect(first).toBe("player-1");
    expect(second).toBe("player-1");
    expect(loaded).toBe(1);
    expect(await deps.resolveAsync("player")).toBe("player-1");
    expect(loaded).toBe(1);
  });

  it("clears failed async loads so they can be retried", async () => {
    let attempts = 0;
    type AsyncDeps = { flaky: string };
    const deps = new DependencyContainer<{}, AsyncDeps>();
    deps.lazy("flaky", async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error("boom");
      }
      return "ok";
    });

    await expect(deps.resolveAsync("flaky")).rejects.toThrow("boom");
    expect(await deps.resolveAsync("flaky")).toBe("ok");
    expect(attempts).toBe(2);
  });

  it("resolves sync dependencies through resolveAsync", async () => {
    const deps = createDependencyContainer({ app: { name: "app" } });
    expect(await deps.resolveAsync("app")).toEqual({ name: "app" });
  });
});
