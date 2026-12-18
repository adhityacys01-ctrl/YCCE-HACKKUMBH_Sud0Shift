import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { BtwinQueryProvider } from "@/lib/api/queryProvider";
import { AppShell } from "@/components/layout/AppShell";

const geistSans = localFont({
  src: "../../node_modules/next/dist/next-devtools/server/font/geist-latin.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
});

const geistMono = localFont({
  src: "../../node_modules/next/dist/next-devtools/server/font/geist-mono-latin.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  icons: { icon: "/btwin.svg" },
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
