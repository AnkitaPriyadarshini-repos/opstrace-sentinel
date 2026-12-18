import { defineStorage } from '@aws-amplify/backend';

/**
 * S3 knowledge & log storage bucket.
 * Each authenticated Cognito identity reads/writes strictly under its own prefix.
 */
export const storage = defineStorage({
  name: 'opstraceKnowledge',
  access: (allow) => ({
    'knowledge/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
    ],
  }),
});
