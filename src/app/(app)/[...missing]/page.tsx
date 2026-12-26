import { notFound } from "next/navigation";

export { metadata } from "../not-found";

/**
 * Every address no page answers. It answers not found, which draws the app's own page for that (not-found.tsx), so
 * the writer stays inside the frame, with the sidebar and a way back, where
 * the framework's own 404 stands outside it.
 */
export default function MissingPage() {
  notFound();
}
