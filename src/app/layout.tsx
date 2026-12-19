import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Speakspace | English speaking practice",
  description:
    "Practice speaking English, listen back to your recordings, and keep them in one shared demo library.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
