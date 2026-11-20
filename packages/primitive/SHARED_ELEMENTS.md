# Shared elements

`SharedElement` identifies a visual element across a synchronous state change.
Use the same `match` in the old and new view, and run the model update through
`transitionSharedElements`. The element can change parents, position and size.

```js
import { ref, SharedElement, Show, transitionSharedElements } from "@timeless/timeless";

// Model
const expanded = ref(false);
function expand() {
  return transitionSharedElements(() => expanded.as(true), { duration: 400 });
}
function collapse() {
  return transitionSharedElements(() => expanded.as(false), { duration: 400 });
}

// View: bind buttons to expand/collapse in the model.
Show({
  when: expanded,
  ok: () => [SharedElement({ match: "photo:42", style: { width: "480px", height: "320px" }, attributes: { n: "photo-detail" } }, ["Photo"])],
  else: () => [SharedElement({ match: "photo:42", style: { width: "96px", height: "64px" }, attributes: { n: "photo-thumbnail" } }, ["Photo"])],
});
```

The default duration is 300 milliseconds. The returned promise settles when the
transition ends or is superseded. A duration of zero applies the update directly.
Updates must be synchronous: fetch data first, then transition the state change.
An update error rejects the promise; it is never retried.

Matches belong to one document or native window. Prefix keys when independent
features can use the same IDs. Only one visible endpoint per match may exist in
each state; ambiguous matches are skipped. Hidden or zero-size views are skipped.
The live destination owns layout; snapshots have no event handlers.

The DOM host freezes the matched light-DOM content in inert visual layers. Only
translation, scale and opacity animate through the Web Animations API; the page
keeps rendering normally. Plain text uses isolated box resizing so its glyphs keep
their font size instead of stretching during the crossfade. Retargeting freezes the layers at their currently visible
geometry and blend, then moves them toward the new destination, including a third
layout. Hidden destinations and snapshots are restored or removed on completion,
cancellation and errors. Hosts without Web Animations apply the update directly.
Closed shadow trees and video frames are not captured by DOM cloning.
macOS uses AppKit snapshots and Core Animation. Other hosts can provide
`Platform.transitionSharedElements`; without it updates still work immediately.
Reduced-motion settings skip movement on supported hosts.

The shared shadcn example's Transition page demonstrates both local expansion
and a separate `/home/transition/detail` route. Its model wraps history push,
back and forward in `transitionSharedElements`; the card and title have the
same matches in the two page views. The route changes synchronously inside the
callback, so the host captures the outgoing page before hiding it and measures
the incoming page afterwards. Cached hidden pages do not contribute matches.
This runs on web and native; it does not cross documents or native windows.
