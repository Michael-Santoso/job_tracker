import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { CycleProvider } from "@/context/CycleContext";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ApplyPilot",
  description: "AI-powered job application manager",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <CycleProvider>
          {children}
        </CycleProvider>
      </body>
    </html>
  );
}
