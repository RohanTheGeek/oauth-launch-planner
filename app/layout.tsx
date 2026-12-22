import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Familjen_Grotesk } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

const heading = Familjen_Grotesk({ subsets: ["latin"], variable: "--font-heading" });
const body = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--font-body", adjustFontFallback: false });

export const metadata: Metadata = {
  title: { default: "OAuth launch planner", template: "%s | OAuth launch planner" },
  description: "Find out what it takes to get an OAuth app approved, for your team, a few customers or anyone.",
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${heading.variable} ${body.variable}`}>
      <body>
        <header className="site-header"><Link href="/">OAuth launch planner</Link></header>
        <main>{children}</main>
      </body>
    </html>
  );
}
