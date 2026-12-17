import { AppFrame } from "@/components/app-frame/app-frame";

/** Every signed-in page sits in the app frame. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppFrame>{children}</AppFrame>;
}
