import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { storage } from './storage/resource';

/**
 * OpsTrace AWS Amplify Gen 2 backend definition.
 * Wires Cognito Auth, AppSync/DynamoDB Data models, and S3 Storage.
 */
export const backend = defineBackend({
  auth,
  data,
  storage,
});
