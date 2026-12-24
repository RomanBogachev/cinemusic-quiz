import type { Metadata } from "next";
import "./globals.css";
import { EditHistoryGuard } from "./admin/_components/EditHistoryGuard";

export const metadata: Metadata = {
  title: "Quiz for Friends",
  description: "Self-hosted платформа для домашних квизов"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body className="grain min-h-screen bg-cinema-radial font-sans antialiased">
        <EditHistoryGuard />
        {children}
      </body>
    </html>
  );
}
