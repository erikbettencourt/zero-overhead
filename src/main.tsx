import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

function render() {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

// Static previews (Netlify) have no Worker, so /api is answered in the browser from sample data.
// The flag is fixed at build time, so normal builds leave the stand-in out entirely.
if (import.meta.env.VITE_SAMPLE_PREVIEW === "1") {
  void import("./preview/sampleApi").then(({ installSampleApi }) => {
    installSampleApi();
    render();
  });
} else {
  render();
}
