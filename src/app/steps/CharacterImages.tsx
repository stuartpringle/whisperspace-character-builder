import { useState } from "react";
import { isWhisperspaceMediaUrl, type NpcImageKind } from "@whisperspace/sdk";
import type { BuilderApp } from "../useBuilderApp";
import { csrfToken, describeNpcError } from "../../bestiary/client";
import { IMAGE_KIND_LABEL, ImageSlots } from "../../ui/ImageSlots";

/**
 * A character's portrait and token, as NPCs have: uploaded to the account's media straight away,
 * kept on the sheet like any other change (saved with the character; a picture replaced or removed
 * is deleted from the server once the save goes through). Needs an account.
 */
export function CharacterImages({ app }: { app: BuilderApp }) {
  const { sheet, updateSheet, user, platformClient, setAuthDialogOpen, setAuthPostLoginAction } = app;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  if (!user) {
    return (
      <p className="muted">
        A portrait and a token for the table:{" "}
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setAuthPostLoginAction("none");
            setAuthDialogOpen(true);
          }}
        >
          log in
        </button>{" "}
        to add them.
      </p>
    );
  }

  const setImage = (kind: NpcImageKind, url: string | undefined) =>
    updateSheet((prev) => {
      const images = { ...prev.images, [kind]: url };
      if (!url) delete images[kind];
      return { ...prev, images: Object.keys(images).length ? images : undefined };
    });

  const upload = async (kind: NpcImageKind, file: File, frame: boolean) => {
    setBusy(true);
    setMessage(null);
    const result = await platformClient.uploadCharacterImage(kind, file, csrfToken(), { frame });
    setBusy(false);
    if (!result.ok) return setMessage({ kind: "error", text: describeNpcError(result) });
    setImage(kind, result.data.url);
    setMessage({ kind: "ok", text: `${IMAGE_KIND_LABEL[kind]} added. Save the character to keep it.` });
  };

  return (
    <div className="stack npc-image-panel">
      <ImageSlots
        name={sheet.name}
        images={Object.fromEntries(Object.entries(sheet.images ?? {}).filter(([, url]) => isWhisperspaceMediaUrl(url)))}
        disabled={busy}
        onUpload={(kind, file, frame) => void upload(kind, file, frame)}
        onRemove={(kind) => {
          setMessage(null);
          setImage(kind, undefined);
        }}
      />
      {message && <p className={message.kind === "error" ? "npc-error" : "npc-ok"}>{message.text}</p>}
    </div>
  );
}
