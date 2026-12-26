import AppNotFound from "../not-found";

export { metadata } from "../not-found";

/**
 * Every address no page answers. It shows the app's own not-found page, so
 * the writer stays inside the frame, with the sidebar and a way back, where
 * the framework's own 404 stands outside it.
 */
export default function MissingPage() {
  return <AppNotFound />;
}
