"use client";

import { useEffect } from "react";
import { reloadIfStaleAction } from "@/lib/action-client";

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    if (reloadIfStaleAction(error)) return;
    console.error(error);
  }, [error]);
  return (
    <html lang="he" dir="rtl">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "12px",
          padding: "24px",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif",
          background: "#f8f7f4",
          color: "#1c1c1c",
          textAlign: "center",
        }}
      >
        <h1 style={{ margin: 0, fontSize: "24px", fontWeight: 700 }}>משהו השתבש</h1>
        <p dir="ltr" style={{ margin: 0, fontSize: "15px", color: "#555" }}>
          Something went wrong. Please try again.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          style={{
            marginTop: "8px",
            padding: "10px 20px",
            borderRadius: "10px",
            border: "none",
            background: "#1c1c1c",
            color: "#ffffff",
            fontSize: "15px",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          נסו שוב · Try again
        </button>
      </body>
    </html>
  );
}
