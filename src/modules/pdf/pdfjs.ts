// pdf.js, loaded only when the PDF importer opens (import("./pdf/pdfjs")): it's large, and only
// module authors importing a PDF need it. The worker is served as its own file.
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import * as pdfjs from "pdfjs-dist";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export { pdfjs };
