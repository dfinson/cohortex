import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { App, type Step } from "./App";
import "./index.css";

// Each spec-site stage page is a bare app page whose #app-root names its stage.
const root = document.getElementById("app-root");
if (root?.dataset.page) {
  createRoot(root).render(
    <StrictMode>
      <TooltipProvider>
        <App step={root.dataset.page as Step} />
      </TooltipProvider>
    </StrictMode>,
  );
}