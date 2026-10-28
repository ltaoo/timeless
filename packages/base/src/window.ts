export type WindowJSON =
  | null
  | boolean
  | number
  | string
  | WindowJSON[]
  | { [key: string]: WindowJSON };

export interface WindowTemplate {
  label: string;
  create?: boolean;
  title?: string;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  resizable?: boolean;
}

export interface WindowContext {
  id: string;
  template: string;
  params: Record<string, WindowJSON>;
}

export interface CreateWindowOptions {
  id: string;
  template: string;
  params?: Record<string, WindowJSON>;
  title?: string;
  width?: number;
  height?: number;
}

export interface HostWindowOptions extends CreateWindowOptions {
  params: Record<string, WindowJSON>;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  resizable: boolean;
}

export interface WindowHost {
  currentWindow: WindowContext;
  get(id: string): WindowContext | null;
  show(options: HostWindowOptions): void | Promise<void>;
  focus(id: string): void | Promise<void>;
  close(id: string): void | Promise<void>;
  onClosed(handler: (id: string) => void): () => void;
}
