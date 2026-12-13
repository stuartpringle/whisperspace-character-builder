import type { ReactNode } from "react";

// A titled card: the building block of a page's content (Settings' Account, Preferences and
// Connections, for example). `actions` sit to the right of the title.

type Props = {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
};

export function Section({ title, description, actions, children, className }: Props) {
  return (
    <section data-aos="fade-up" className={`card cut-corner-padded section${className ? ` ${className}` : ""}`}>
      <div className="section-head">
        <div className="section-head-text">
          <h2>{title}</h2>
          {description ? <p className="muted">{description}</p> : null}
        </div>
        {actions ? <div className="section-actions">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
