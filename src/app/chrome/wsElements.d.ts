import type { DetailedHTMLProps, HTMLAttributes } from "react";

// The shared Whisperspace elements (shared-ui's ws.js, loaded in index.html): <ws-header> and
// <ws-footer>, for JSX.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "ws-header": DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { sticky?: string; site?: string; account?: string };
      "ws-footer": DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { site?: string };
    }
  }
}
