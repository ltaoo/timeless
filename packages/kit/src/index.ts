// export { Result } from '@timeless/inner-base';

export { ApplicationModel } from "./app";
export type { ThemeTypes, OrientationTypes, KeyboardEvent } from "./app/types";
export { ClipboardModel } from "./clipboard";
export { StorageCore } from "./storage";
export {
  HLSPlayerCore,
  type HLSPlayerMountOptions,
  type HLSPlayerReason,
  type HLSPlayerSession,
  type HLSPlayerState,
  type HLSPlayerStatus,
} from "./hls-player";
// export {} from "./system";
export { HistoryCore } from "./history";
export { NavigatorCore } from "./navigator";
export { HttpClientCore } from "./http_client";
export {
  SocketClientCore,
  type MaybePromise,
  type SocketCloseReason,
  type SocketConnection,
  type SocketMessageMeta,
  type SocketOpenOptions,
} from "./http_client/socket";
export {
  ChannelCore,
  type ChannelCoreProps,
  type ChannelMessageMeta,
  type ChannelReconnectInfo,
  type ChannelSentMessage,
  type ChannelState,
  type ChannelStatus,
} from "./channel";
export { RouteViewCore, RouteMenusModel } from "./route_view";
export { buildRoutes } from "./route_view/utils";
export type {
  OriginalRouteConfigure,
  PageKeysType,
  PathnameKey,
  RouteConfig,
  RouteConfigure,
  BuildRoutesPageKeys,
  ConfigureForPageKeys,
} from "./route_view/utils";
export { ListCore } from "./list";
export { RequestCore, type RequestPayload } from "./request";
export { request, request_factory } from "./request/utils";
export {
  DependencyContainer,
  createDependencyContainer,
  type DependencyMap,
} from "./dependency-container";
// export * from "./multiple";

export * from "./app/platform";
export * from "./audio";
