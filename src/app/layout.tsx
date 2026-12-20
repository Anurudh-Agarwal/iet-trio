import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Speakspace | AI English conversation",
  description:
    "Practice spoken English with your AI conversation partner. Speak naturally and hear your teacher reply out loud.",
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
