import { useEffect } from "react";

/** Goes to another page of the builder. */
export function Redirect({ to, navigate }: { to: string; navigate: (path: string) => unknown }) {
  useEffect(() => void navigate(to), [to]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
