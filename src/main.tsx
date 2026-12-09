import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { DialogHost } from "./ui/dialogs";
import { DisplayNameHost } from "./ui/displayName";
import { ReportHost } from "./ui/reportDialog";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <DialogHost />
    <DisplayNameHost />
    <ReportHost />
  </React.StrictMode>
);
