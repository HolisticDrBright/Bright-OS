import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/orbitron";
import "@fontsource/rajdhani/latin-500.css";
import "@fontsource/rajdhani/latin-600.css";
import "@fontsource/rajdhani/latin-700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "BRIGHT OS",
  description: "Mission control for the Bright empire",
};

export const viewport: Viewport = {
  themeColor: "#050A14",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        className="f-inter"
        style={{ fontSize: 13 }}
      >
        {children}
      </body>
    </html>
  );
}
