/**
 * Browser entry point for the interactive web demo.
 * Mounts the root React App component and loads global styles into index.html.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
