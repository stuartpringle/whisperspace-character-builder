import { useRef, useState } from "react";
import type { PlatformClient } from "@whisperspace/sdk/platform-client";
import { readCsrfCookie } from "../platform/characterApi";

/** A picture for a homebrew entry (a handout): upload one (stored on Whisperspace), or remove it. */
export function ImageField({ value, onChange, client }: { value: string | undefined; onChange: (url: string | undefined) => void; client: PlatformClient }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    const result = await client.uploadHomebrewMedia(file, readCsrfCookie());
    setBusy(false);
    if (input.current) input.current.value = "";
    if (result.ok) onChange(result.data.url);
    else setError(result.error === "image_too_large" ? "That image is too large (max 7 MB)." : result.error === "unsupported_image" ? "Use a PNG, JPEG, WebP or GIF image." : "Couldn't upload it.");
  };

  return (
    <div className="image-field">
      {value ? <img src={value} alt="" /> : null}
      <div className="inline wrap">
        <button type="button" className="ghost" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? "Uploading…" : value ? "Replace picture" : "+ Upload a picture"}
        </button>
        {value ? <button type="button" className="ghost danger" onClick={() => onChange(undefined)}>Remove picture</button> : null}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden aria-label="Picture file" onChange={(e) => void upload(e.target.files?.[0])} />
      </div>
      {error ? <p className="error">{error}</p> : null}
    </div>
  );
}
