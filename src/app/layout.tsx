import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { currentUser } from "@clerk/nextjs/server";
import { Inter } from "next/font/google";
import { notFound } from "next/navigation";
import "./globals.css";
import { ThemeScript } from "@/components/theme-script";
import { isAllowedUserEmail, isLocalAuthBypassEnabled } from "@/lib/auth";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "JobPilot Mission Control",
  description: "Personal job-search CRM and agent pipeline.",
  applicationName: "JobPilot",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const localAuthBypass = isLocalAuthBypassEnabled();
  const user = localAuthBypass ? null : await currentUser();
  const primaryEmail = user?.primaryEmailAddress?.emailAddress;

  if (
    user &&
    !isAllowedUserEmail({
      email: primaryEmail,
      allowedEmail: process.env.ALLOWED_USER_EMAIL,
    })
  ) {
    notFound();
  }

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        {localAuthBypass ? (
          <>
            <ThemeScript />
            {children}
          </>
        ) : (
          <ClerkProvider>
            <ThemeScript />
            {children}
          </ClerkProvider>
        )}
      </body>
    </html>
  );
}
