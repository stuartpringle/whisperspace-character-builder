import { Modal } from "../../ui/Modal";
import { downloadCharacter, exportCharacterPdf } from "../../storage/transfer";
import { CharacterPrintPreview } from "../../export/pdf/Preview";
import type { BuilderApp } from "../useBuilderApp";

/** Print preview of a character sheet (opened from the save menu or a character view). */
export function PrintPreviewModal({ app }: { app: BuilderApp }) {
  const {
    skillsData,
    printPreview,
    setPrintPreview,
  } = app;
  return printPreview && skillsData ? (
      <Modal title="Print PDF Preview" onClose={() => setPrintPreview(null)} cardClassName="preview-modal-card">
        <p className="muted">
          Previewing the one-page print layout for {printPreview.title}. Use this to check placement before exporting the PDF.
        </p>
        <div className="print-preview-shell">
          <CharacterPrintPreview
            sheet={printPreview.sheet}
            skillsData={skillsData}
            derivedStats={{ speed: printPreview.speed }}
          />
        </div>
        <div className="catalog-actions">
          <button className="ghost" onClick={() => downloadCharacter(printPreview.sheet)}>
            Export Whisperspace Character JSON
          </button>
          <button
            className="primary"
            onClick={() => void exportCharacterPdf(printPreview.sheet, skillsData, { speed: printPreview.speed })}
          >
            Export Print PDF
          </button>
        </div>
      </Modal>
    ) : null;
}
