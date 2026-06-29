import React from "react";
import { createRoot } from "react-dom/client";
import AppWithAuth from "./AppWithAuth.jsx";
import { AuthProvider } from "./AuthContext.jsx";
import ErrorBoundary from "./ErrorBoundary.jsx";
import "./styles.css";

console.log("Main.jsx is loading...");

const rootElement = document.getElementById("root");
if (rootElement) {
  console.log("Creating React root...");
  try {
    createRoot(rootElement).render(
      <React.StrictMode>
        <ErrorBoundary>
          <AuthProvider>
            <AppWithAuth />
          </AuthProvider>
        </ErrorBoundary>
      </React.StrictMode>
    );
    console.log("React app rendered!");
  } catch (error) {
    console.error("Failed to render app:", error);
    rootElement.innerHTML = `
      <div style="padding: 20px; font-family: Arial; background-color: #fee; color: #c00;">
        <h1>⚠️ Failed to load application</h1>
        <p><strong>Error:</strong> ${error.message}</p>
        <pre>${error.stack}</pre>
      </div>
    `;
  }
} else {
  console.error("Root element not found!");
  document.body.innerHTML = '<h1 style="color: red; padding: 20px;">Error: Root element not found!</h1>';
}