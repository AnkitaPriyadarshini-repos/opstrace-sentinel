import { AmplifyGen2BackendAdapter } from '@/lib/amplify/adapter';
import { ExecutionMode } from '@/types/opstrace';
import { OpsTraceBackendService } from './interface';
import { LocalMockBackendAdapter } from './localAdapter';

const localInstance = new LocalMockBackendAdapter();
const amplifyGen2Instance = new AmplifyGen2BackendAdapter();

/**
 * Single factory returning the active OpsTraceBackendService implementation.
 *
 * To migrate to AWS Amplify (Gen 3) managed PostgreSQL / Auth APIs:
 * 1. Implement `OpsTraceBackendService` in `src/lib/amplify/gen3Adapter.ts`.
 * 2. Return that adapter here when `NEXT_PUBLIC_BACKEND_PROVIDER === 'amplify-gen3'`.
 */
export function getBackendService(mode: ExecutionMode): OpsTraceBackendService {
  const configuredProvider = process.env.NEXT_PUBLIC_BACKEND_PROVIDER;
  if (mode === 'local' || configuredProvider === 'local') {
    return localInstance;
  }

  return amplifyGen2Instance;
}

export type { OpsTraceBackendService } from './interface';
