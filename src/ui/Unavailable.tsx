import { AppLink } from "./AppLink";
import { LoadError } from "./LoadError";

/**
 * A page whose item couldn't be opened: gone or not shared (a 403 or 404), or a failed load
 * (offered again). Always with a way back.
 */
export function Unavailable({ status, gone, failed, back, navigate, onRetry }: {
  status: number;
  gone: string;
  failed: string;
  back: { href: string; label: string };
  navigate: (href: string) => unknown;
  onRetry: () => void;
}) {
  const missing = status === 403 || status === 404;
  return (
    <div className="unavailable">
      {missing ? <p>{gone}</p> : <LoadError message={failed} onRetry={onRetry} />}
      <p>
        <AppLink href={back.href} navigate={navigate}>
          ← {back.label}
        </AppLink>
      </p>
    </div>
  );
}
