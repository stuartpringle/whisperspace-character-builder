import type { ReactNode } from "react";

// The top of every page: its title, an optional line under it, and the page's actions (one
// primary button and a "⋯" menu, usually). `hero` is the large branded title, used on the
// builder's first step.

type Props = {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  hero?: boolean;
};

export function PageHeader({ title, subtitle, actions, hero = false }: Props) {
  return (
    <div className={`page-header${hero ? " hero" : ""}`} data-aos="fade-up">
      <div className="page-header-text">
        <h1>{title}</h1>
        {subtitle ? <p className="page-header-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="page-header-actions">{actions}</div> : null}
    </div>
  );
}
