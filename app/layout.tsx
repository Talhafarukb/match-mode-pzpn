import type { Metadata, Viewport } from "next";
import { DM_Serif_Display, Nunito_Sans } from "next/font/google";
import { Backdrop } from "@/components/backdrop";
import { PrefsRoot } from "@/components/prefs";
import "./globals.css";

// Headlines: an elegant, high-contrast serif in the spirit of the "POLSKA" wordmark. Free Google font:
// swap for the official PZPN typeface only once it is supplied and licensed.
const serif = DM_Serif_Display({ variable: "--font-serif", subsets: ["latin", "latin-ext"], weight: "400", style: ["normal", "italic"] });
// Body and numbers: a clean humanist sans, a free stand-in for Avenir Medium.
const nunito = Nunito_Sans({ variable: "--font-nunito", subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: "Match Mode",
  description: "Put your phone down, watch the match, and earn real football rewards.",
};

export const viewport: Viewport = {
  themeColor: "#7f1416",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${serif.variable} ${nunito.variable} h-full antialiased`}>
      <body className="relative min-h-full">
        <Backdrop />
        <PrefsRoot />
        {children}
      </body>
    </html>
  );
}
