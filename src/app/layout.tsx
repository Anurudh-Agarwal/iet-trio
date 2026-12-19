import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Speakspace | English speaking practice",
  description: "Record, replay, and keep your English speaking practice in one place.",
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
