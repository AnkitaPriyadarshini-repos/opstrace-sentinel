import { defineData } from '@aws-amplify/backend';
import { opsTraceSchema, type Schema } from '../../src/lib/amplify/schema';

export type { Schema };

export const data = defineData({
  schema: opsTraceSchema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
