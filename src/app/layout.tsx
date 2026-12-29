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
    <html lang="en" className="dark">
      <body className="font-sans bg-black text-[#f4f4f5] selection:bg-zinc-200 selection:text-zinc-950">
        {children}
      </body>
    </html>
  );
}
