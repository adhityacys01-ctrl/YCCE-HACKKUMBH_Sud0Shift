import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { BtwinQueryProvider } from "@/lib/api/queryProvider";
import { AppShell } from "@/components/layout/AppShell";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Btwin — Virtual Cell Perturbation & Active Learning Lab",
  description:
    "Btwin (MED-01): Predict unseen CRISPRi transcriptional shifts, estimate epistemic uncertainty, and optimize 10-round active experimental selection.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-canvas text-ink">
        <BtwinQueryProvider>
          <AppShell>{children}</AppShell>
        </BtwinQueryProvider>
      </body>
    </html>
  );
}
