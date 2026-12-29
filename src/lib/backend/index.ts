import { AmplifyGen2BackendAdapter } from '@/lib/amplify/adapter';
import { AmplifyGen3BackendAdapter } from '@/lib/amplify/gen3Adapter';
import { BackendProviderId, ExecutionMode } from '@/types/opstrace';
import { OpsTraceBackendService } from './interface';
import { LocalMockBackendAdapter } from './localAdapter';

const localInstance = new LocalMockBackendAdapter();
const amplifyGen2Instance = new AmplifyGen2BackendAdapter();
const amplifyGen3Instance = new AmplifyGen3BackendAdapter();

/**
 * Single factory returning the active OpsTraceBackendService implementation.
 *
 * Routes:
 * - `mode === 'local'` or `NEXT_PUBLIC_BACKEND_PROVIDER === 'local'` -> LocalMockBackendAdapter
 * - `providerHint === 'amplify-gen3'` or `NEXT_PUBLIC_BACKEND_PROVIDER === 'amplify-gen3'` -> AmplifyGen3BackendAdapter
 * - otherwise -> AmplifyGen2BackendAdapter
 */
export function getBackendService(
  mode: ExecutionMode,
  providerHint?: BackendProviderId
): OpsTraceBackendService {
  const configuredProvider = process.env.NEXT_PUBLIC_BACKEND_PROVIDER;
  if (mode === 'local' || configuredProvider === 'local') {
    return localInstance;
  }

  if (providerHint === 'amplify-gen3' || configuredProvider === 'amplify-gen3') {
    return amplifyGen3Instance;
  }

  return amplifyGen2Instance;
}

export type { OpsTraceBackendService } from './interface';
