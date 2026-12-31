import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'OpsTrace Sentinel — Refusal-First SRE Incident Copilot',
  description:
    'Deterministic, line-citation gated incident copilot for on-call SRE and platform engineers on AWS Amplify Gen 3 with Postgres RLS. Optional Amazon Bedrock integration is disabled and not benchmarked.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans bg-[#F6F5F1] text-[#171715] selection:bg-[#171715] selection:text-[#F6F5F1]">
        {children}
      </body>
    </html>
  );
}
