import type { Metadata, Viewport } from "next";
import { EB_Garamond, Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { earlyKeyScript } from "@/components/inbox/early-key";
import { themeScript, themeStorageKey } from "@/lib/theme";
import { cn } from "@/lib/utils";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// The brand serif, for brand moments only (docs/brand.md). The logo's letters
// are outlines and need no font.
const ebGaramond = EB_Garamond({
  variable: "--font-brand",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Hone",
  description:
    "A writing tool for people who want to keep thinking for themselves.",
};

// On a phone the page shrinks above the keyboard, so what sits at the foot of
// the screen, such as the inbox's capture, stays in sight while typing. It
// runs to the screen's edges, and what is pinned to an edge pads itself clear
// of the notch and the home indicator (the safe-area insets in globals.css).
// No theme-color: the browser takes the page's own, which follows the theme
// the writer picked on this device, not only the device's.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme script sets the class on <html> before the first paint, so
    // React finds it changed.
    <html
      lang="en"
      className={cn(geistSans.variable, geistMono.variable, ebGaramond.variable, "h-full antialiased")}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* N, pressed before the app has loaded, still opens the capture. */}
        <script dangerouslySetInnerHTML={{ __html: earlyKeyScript }} />
      </head>
      <body className="flex min-h-full flex-col">
        {/* A choice for this device, kept in localStorage; System follows the device. */}
        <ThemeProvider attribute="class" storageKey={themeStorageKey} disableTransitionOnChange>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
