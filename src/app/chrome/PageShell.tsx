import type { ReactNode } from "react";
import { SiteHeader } from "./SiteHeader";
import { AppFooter } from "./AppFooter";
import { AuthDialog } from "./AuthDialog";
import { UnsavedPrompt } from "./UnsavedPrompt";
import { PrintPreviewModal } from "./PrintPreviewModal";
import type { BuilderApp } from "../useBuilderApp";

/** Every page's frame: the shared site header (full width), the page, the footer, and the
 *  app-wide dialogs. */
export function PageShell({ app, children }: { app: BuilderApp; children: ReactNode }) {
  return (
    <>
      <SiteHeader app={app} />
      <div className="app">
        <main className="page-main">{children}</main>
        <AppFooter app={app} />
        <AuthDialog app={app} />
        <UnsavedPrompt app={app} />
        <PrintPreviewModal app={app} />
      </div>
    </>
  );
}
