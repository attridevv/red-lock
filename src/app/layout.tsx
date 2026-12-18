import type { Metadata, Viewport } from "next";
import { Anton, Inter, JetBrains_Mono } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import { Shell } from "@/components/shell";

const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-anton" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jet = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jet" });

export const metadata: Metadata = {
  title: "Red Lock: clear the exam",
  description: "Tell it the exam and the date. Red Lock researches every paper, cutoff and syllabus, then teaches, drills, mocks and grades you until you clear it.",
};
export const viewport: Viewport = { themeColor: "#09090a" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${anton.variable} ${inter.variable} ${jet.variable}`}>
      <body className="grain font-sans antialiased">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
