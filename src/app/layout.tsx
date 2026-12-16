import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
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

export const metadata: Metadata = {
  title: "Hone",
  description:
    "A writing tool for people who want to keep thinking for themselves.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme script sets the class on <html> before the first paint, so
    // React finds it changed.
    <html
      lang="en"
      className={cn(geistSans.variable, geistMono.variable, "h-full antialiased")}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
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
