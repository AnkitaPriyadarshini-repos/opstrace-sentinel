import type { Metadata } from 'next';
import { VerifyWorkspace } from '@/components/verify/VerifyWorkspace';

export const metadata: Metadata = {
  title: 'Verify an AI Answer — OpsTrace Sentinel',
  description:
    'Redact incident logs locally in the browser, build a strict line-tagged prompt, and verify an external AI JSON response against OpsTrace Sentinel citation and allowlist gates.',
};

export default function VerifyPage() {
  return <VerifyWorkspace />;
}
