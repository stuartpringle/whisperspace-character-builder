import { useRef } from "react";
import { HandoutText } from "./HandoutText";

type Tool = { label: string; title: string; wrap?: [string, string]; prefix?: string; insert?: string };
const TOOLS: Tool[] = [
  { label: "B", title: "Bold (**text**)", wrap: ["**", "**"] },
  { label: "I", title: "Italic (*text*)", wrap: ["*", "*"] },
  { label: "S", title: "Struck out (~~text~~)", wrap: ["~~", "~~"] },
  { label: "▮▮", title: "Redacted (||text||): players see black bars", wrap: ["||", "||"] },
  { label: "H", title: "Heading (# at the start of a line)", prefix: "# " },
  { label: "h", title: "Subheading (## at the start of a line)", prefix: "## " },
  { label: "❝", title: "Quote (> at the start of a line)", prefix: "> " },
  { label: "•", title: "List item (- at the start of a line)", prefix: "- " },
  { label: "—", title: "Divider (--- on its own line)", insert: "\n---\n" },
];

/** Handout text: a formatting toolbar over the textarea, and a live preview in the chosen font. */
export function HandoutTextField({ value, font, onChange, maxLength, placeholder }: { value: string; font?: string; onChange: (text: string) => void; maxLength: number; placeholder?: string }) {
  const area = useRef<HTMLTextAreaElement>(null);

  const apply = (tool: Tool) => {
    const el = area.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    let next = value;
    let caret: [number, number];
    if (tool.wrap) {
      const inner = value.slice(start, end) || "text";
      next = value.slice(0, start) + tool.wrap[0] + inner + tool.wrap[1] + value.slice(end);
      caret = [start + tool.wrap[0].length, start + tool.wrap[0].length + inner.length];
    } else if (tool.prefix) {
      // Every selected line gets the prefix.
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const lines = value.slice(lineStart, end).split("\n").map((l) => (l.startsWith(tool.prefix!) ? l : tool.prefix + l));
      const joined = lines.join("\n");
      next = value.slice(0, lineStart) + joined + value.slice(end);
      caret = [lineStart + joined.length, lineStart + joined.length];
    } else {
      next = value.slice(0, start) + tool.insert + value.slice(end);
      caret = [start + tool.insert!.length, start + tool.insert!.length];
    }
    if (next.length > maxLength) return;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(...caret);
    });
  };

  return (
    <div className="handout-text-field">
      <div className="handout-toolbar" role="toolbar" aria-label="Formatting">
        {TOOLS.map((tool) => (
          <button key={tool.title} type="button" className="ghost" title={tool.title} aria-label={tool.title} onMouseDown={(e) => e.preventDefault()} onClick={() => apply(tool)}>
            {tool.label}
          </button>
        ))}
      </div>
      <textarea ref={area} rows={8} value={value} maxLength={maxLength} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {value.trim() ? (
        <div className="handout-preview">
          <small className="muted">Preview</small>
          <HandoutText text={value} font={font} />
        </div>
      ) : null}
    </div>
  );
}
