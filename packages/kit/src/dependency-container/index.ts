/** 依赖映射：key 为依赖 token，value 为依赖值类型 */
export type DependencyMap = Record<string, any>;

type DependencyToken<Deps extends object> = string & keyof Deps;
type AsyncDependencyToken<AsyncDeps extends object> = string & keyof AsyncDeps;
type DependencyFactory<Deps extends object, AsyncDeps extends object> = (
  container: DependencyContainer<Deps, AsyncDeps>,
) => unknown;
type DependencyLoader<Deps extends object, AsyncDeps extends object> = (
  container: DependencyContainer<Deps, AsyncDeps>,
) => unknown;

/**
 * 依赖注入容器。
 *
 * 依赖以 token（字符串 key）注册，容器只负责通用的注册、解析与类型映射，
 * 不感知任何具体业务依赖。泛型 `Deps` 描述同步 token 到值类型的映射，
 * 泛型 `AsyncDeps` 描述需要通过 `lazy` 注册、`resolveAsync` 异步加载的 token。
 * 同步依赖会被注入到页面 props 并据此获得类型；异步依赖只通过容器按需解析，
 * 不会被 `inject()` 提前求值。
 */
export class DependencyContainer<
  Deps extends object = DependencyMap,
  AsyncDeps extends object = DependencyMap,
> {
  private readonly factories = new Map<
    string,
    DependencyFactory<Deps, AsyncDeps>
  >();
  private readonly values = new Map<string, unknown>();
  private readonly loaders = new Map<string, DependencyLoader<Deps, AsyncDeps>>();
  private readonly async_values = new Map<string, unknown>();
  private readonly pending = new Map<string, Promise<unknown>>();
  private readonly resolving = new Set<string>();

  constructor(definitions?: Partial<Deps>) {
    if (definitions) {
      for (const key of Object.keys(definitions)) {
        this.values.set(key, (definitions as Record<string, unknown>)[key]);
      }
    }
  }

  /** 由依赖映射创建容器，并从映射推断依赖类型 */
  static create<
    Deps extends object,
    AsyncDeps extends object = DependencyMap,
  >(definitions: Deps): DependencyContainer<Deps, AsyncDeps> {
    return new DependencyContainer<Deps, AsyncDeps>(definitions);
  }

  private clearAsync(key: string): void {
    this.loaders.delete(key);
    this.async_values.delete(key);
    this.pending.delete(key);
  }

  /** 注册或替换一个依赖值，返回容器自身便于链式调用 */
  provide<K extends DependencyToken<Deps>>(key: K, value: Deps[K]): this {
    this.values.set(key, value);
    this.factories.delete(key);
    this.clearAsync(key);
    return this;
  }

  /** 注册一个延迟创建的依赖工厂，首次解析时求值并缓存结果 */
  factory<K extends DependencyToken<Deps>>(
    key: K,
    factory: (container: DependencyContainer<Deps, AsyncDeps>) => Deps[K],
  ): this {
    this.factories.set(key, factory);
    this.values.delete(key);
    this.clearAsync(key);
    return this;
  }

  /**
   * 注册一个异步延迟依赖，首次 `resolveAsync` 时调用 loader。
   * 加载结果会被缓存；并发调用共享同一个 pending promise；
   * 加载失败时清除 pending，允许下次重试。
   */
  lazy<K extends AsyncDependencyToken<AsyncDeps>>(
    key: K,
    loader: (
      container: DependencyContainer<Deps, AsyncDeps>,
    ) => Promise<AsyncDeps[K]> | AsyncDeps[K],
  ): this {
    this.loaders.set(key, loader);
    this.values.delete(key);
    this.factories.delete(key);
    this.async_values.delete(key);
    this.pending.delete(key);
    return this;
  }

  has(key: string): boolean {
    return (
      this.values.has(key) ||
      this.factories.has(key) ||
      this.loaders.has(key) ||
      this.async_values.has(key)
    );
  }

  /** 解析同步依赖；异步依赖需要改用 `resolveAsync` */
  resolve<K extends DependencyToken<Deps>>(key: K): Deps[K] {
    if (this.values.has(key)) {
      return this.values.get(key) as Deps[K];
    }
    const factory = this.factories.get(key);
    if (!factory) {
      if (this.loaders.has(key) || this.async_values.has(key)) {
        throw new Error(`依赖 ${String(key)} 为异步依赖，请使用 resolveAsync`);
      }
      throw new Error(`依赖容器中未注册依赖: ${String(key)}`);
    }
    if (this.resolving.has(key)) {
      throw new Error(`检测到循环依赖: ${String(key)}`);
    }
    this.resolving.add(key);
    try {
      const value = factory(this);
      this.values.set(key, value);
      this.factories.delete(key);
      return value as Deps[K];
    } finally {
      this.resolving.delete(key);
    }
  }

  /** 解析依赖；异步依赖会触发加载并返回 Promise */
  resolveAsync<K extends AsyncDependencyToken<AsyncDeps>>(
    key: K,
  ): Promise<AsyncDeps[K]>;
  resolveAsync<K extends DependencyToken<Deps>>(key: K): Promise<Deps[K]>;
  resolveAsync(key: string): Promise<unknown>;
  resolveAsync(key: string): Promise<unknown> {
    if (this.values.has(key) || this.factories.has(key)) {
      return Promise.resolve(this.resolve(key as DependencyToken<Deps>));
    }
    if (this.async_values.has(key)) {
      return Promise.resolve(this.async_values.get(key));
    }
    const pending = this.pending.get(key);
    if (pending) {
      return pending;
    }
    const loader = this.loaders.get(key);
    if (!loader) {
      return Promise.reject(
        new Error(`依赖容器中未注册依赖: ${String(key)}`),
      );
    }
    let promise!: Promise<unknown>;
    promise = Promise.resolve()
      .then(() => loader(this))
      .then((value) => {
        this.async_values.set(key, value);
        this.loaders.delete(key);
        return value;
      })
      .finally(() => {
        if (this.pending.get(key) === promise) {
          this.pending.delete(key);
        }
      });
    this.pending.set(key, promise);
    return promise;
  }

  /** 已注册的同步 token 列表（值依赖和工厂依赖） */
  keys(): DependencyToken<Deps>[] {
    const keys = new Set<string>();
    for (const key of this.values.keys()) keys.add(key);
    for (const key of this.factories.keys()) keys.add(key);
    return Array.from(keys) as DependencyToken<Deps>[];
  }

  /** 已注册的异步 token 列表（未加载和已加载） */
  asyncKeys(): AsyncDependencyToken<AsyncDeps>[] {
    const keys = new Set<string>();
    for (const key of this.loaders.keys()) keys.add(key);
    for (const key of this.async_values.keys()) keys.add(key);
    return Array.from(keys) as AsyncDependencyToken<AsyncDeps>[];
  }

  /** 解析全部同步依赖为普通对象；不会触碰异步依赖 */
  inject(): Deps {
    const result: Record<string, unknown> = {};
    for (const key of this.keys()) {
      result[key] = this.resolve(key);
    }
    return result as Deps;
  }
}

/** 由依赖映射创建容器，并从映射推断依赖类型 */
export function createDependencyContainer<
  Deps extends object,
  AsyncDeps extends object = DependencyMap,
>(definitions: Deps): DependencyContainer<Deps, AsyncDeps> {
  return DependencyContainer.create<Deps, AsyncDeps>(definitions);
}
