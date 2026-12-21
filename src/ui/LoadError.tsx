/** A failed load: says so (never "none yet") and offers Try again. */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="load-error" role="alert">
      <p className="error">{message}</p>
      {onRetry ? (
        <button type="button" className="ghost" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}
