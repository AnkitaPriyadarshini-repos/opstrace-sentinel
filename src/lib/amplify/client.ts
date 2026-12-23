import { Amplify, type ResourcesConfig } from 'aws-amplify';
import { fetchAuthSession } from 'aws-amplify/auth';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from './schema';

let configured = false;
let configureAttempted = false;
let cachedOutputs: ResourcesConfig | Record<string, unknown> | null = null;

/**
 * Safely hydrates Amplify Gen 2 configuration from `/api/health?includeOutputs=1`
 * so builds never fail when `amplify_outputs.json` has not been generated yet.
 */
export async function ensureAmplifyConfigured(): Promise<boolean> {
  if (configured) return true;
  if (typeof window === 'undefined') return false;
  if (configureAttempted) return configured;

  configureAttempted = true;
  try {
    const res = await fetch('/api/health?includeOutputs=1', { cache: 'no-store' });
    if (!res.ok) return false;
    const payload = (await res.json()) as {
      amplifyConfigured?: boolean;
      amplifyOutputs?: Record<string, unknown> | null;
    };
    if (payload.amplifyConfigured && payload.amplifyOutputs) {
      cachedOutputs = payload.amplifyOutputs;
      Amplify.configure(cachedOutputs as ResourcesConfig, { ssr: true });
      configured = true;
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export async function getClientAuthHeaders(): Promise<Record<string, string>> {
  const ready = await ensureAmplifyConfigured();
  if (!ready) return {};

  try {
    const session = await fetchAuthSession();
    const token =
      session.tokens?.idToken?.toString() ?? session.tokens?.accessToken?.toString();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

export function isAmplifyReady(): boolean {
  return configured;
}

export function getAmplifyDataClient() {
  return generateClient<Schema>();
}
