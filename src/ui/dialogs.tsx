import { useSyncExternalStore, type ReactNode } from "react";
import { Modal } from "./Modal";

// The builder's confirm/alert, used instead of window.confirm/window.alert everywhere.
// Call confirmDialog()/alertDialog() from any code (they return promises); <DialogHost />,
// mounted once in main.tsx, draws them one at a time with the shared Modal. Escape, Close
// and clicking outside count as Cancel.

export type ConfirmOptions = {
  title?: string;
  message: ReactNode;
  /** Label of the confirming button (default "OK"). */
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button, for deleting or discarding. */
  danger?: boolean;
};

type Request = ConfirmOptions & { id: number; kind: "confirm" | "alert"; resolve: (ok: boolean) => void };

let nextId = 1;

let queue: Request[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const current = () => queue[0] ?? null;

function open(request: Omit<Request, "id" | "resolve">): Promise<boolean> {
  return new Promise((resolve) => {
    queue = [...queue, { ...request, id: nextId++, resolve }];
    emit();
  });
}

/** Ask a yes/no question; resolves true only when the user confirms. */
export function confirmDialog(options: ConfirmOptions | string): Promise<boolean> {
  return open({ kind: "confirm", ...(typeof options === "string" ? { message: options } : options) });
}

/** Tell the user something; resolves when they dismiss it. */
export async function alertDialog(options: Omit<ConfirmOptions, "cancelLabel" | "danger"> | string): Promise<void> {
  await open({ kind: "alert", ...(typeof options === "string" ? { message: options } : options) });
}

function settle(ok: boolean) {
  const [first, ...rest] = queue;
  if (!first) return;
  queue = rest;
  emit();
  first.resolve(ok);
}

export function DialogHost() {
  const request = useSyncExternalStore(subscribe, current);
  if (!request) return null;
  const isAlert = request.kind === "alert";
  return (
    <Modal
      // A fresh Modal per request, so focus handling starts over for each one.
      key={request.id}
      title={request.title ?? (isAlert ? "Notice" : "Are you sure?")}
      onClose={() => settle(false)}
      cardClassName="dialog-card"
      titleAs="h3"
    >
      <div className="stack">
        <div className="dialog-message">{request.message}</div>
        <div className="inline wrap dialog-actions">
          {!isAlert && (
            <button type="button" className="ghost" onClick={() => settle(false)}>
              {request.cancelLabel ?? "Cancel"}
            </button>
          )}
          <button
            type="button"
            className={request.danger ? "ghost danger" : "primary"}
            data-autofocus
            onClick={() => settle(true)}
          >
            {request.confirmLabel ?? "OK"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
