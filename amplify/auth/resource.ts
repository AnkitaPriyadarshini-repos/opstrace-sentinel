import { defineAuth } from '@aws-amplify/backend';

/**
 * Amazon Cognito authentication configuration for OpsTrace.
 * Uses email + password sign-in and userPool ownership for workspaces & incidents.
 */
export const auth = defineAuth({
  loginWith: {
    email: true,
  },
});
