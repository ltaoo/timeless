import { native_bridge } from "./bridge";

/** Synchronous string storage, suitable for StorageCore.client. */
export function create_storage_client() {
  return {
    getItem(key: string): string | null {
      return native_bridge().storage("get", String(key), "");
    },
    setItem(key: string, value: string): void {
      native_bridge().storage("set", String(key), String(value));
    },
    removeItem(key: string): void {
      native_bridge().storage("remove", String(key), "");
    },
    clear(): void {
      native_bridge().storage("clear", "", "");
    },
  };
}
