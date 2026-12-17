import { notFound } from "next/navigation";

// Unknown URLs under the hidden /[lang] root render (app)/not-found.tsx inside the app chrome.
export default function Missing() {
  notFound();
}
