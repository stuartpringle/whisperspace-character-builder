import type { ReactNode } from "react";
import { SiteHeader } from "./SiteHeader";
import { AppFooter } from "./AppFooter";
import { AuthDialog } from "./AuthDialog";
import { EmailConfirmBanner } from "./EmailConfirmBanner";
import { UnsavedPrompt } from "./UnsavedPrompt";
import { PrintPreviewModal } from "./PrintPreviewModal";
import type { BuilderApp } from "../useBuilderApp";

/** Every page's frame: the shared site header and footer (full width), the page, and the
 *  app-wide dialogs. */
export function PageShell({ app, children }: { app: BuilderApp; children: ReactNode }) {
  return (
    <>
      <SiteHeader app={app} />
      <div className="app">
        <EmailConfirmBanner app={app} />
        <main className="page-main">{children}</main>
        <AuthDialog app={app} />
        <UnsavedPrompt app={app} />
        <PrintPreviewModal app={app} />
      </div>
      <AppFooter app={app} />
    </>
  );
}
