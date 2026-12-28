import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'OpsTrace Sentinel — AI Incident & Knowledge Copilot',
  description:
    'Deterministic + Amazon Bedrock SRE incident copilot with live 5-stage reasoning traces, fail-closed line citations, and AWS Amplify Gen 3 hosting and backend persistence.',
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
