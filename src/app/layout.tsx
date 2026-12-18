import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'OpsTrace — AI Incident & Knowledge Copilot',
  description:
    'Deterministic + LLM-assisted SRE incident copilot with live 5-stage reasoning traces, cited log/runbook excerpts, and AWS Amplify Gen 2 persistence.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans bg-[#09090B] text-[#FAFAFA] selection:bg-zinc-200 selection:text-zinc-950">
        {children}
      </body>
    </html>
  );
}
