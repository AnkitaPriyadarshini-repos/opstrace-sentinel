/**
 * Shared security & quota constants safe to import in both client and server modules.
 */
export const MAX_PASTED_LOG_BYTES = 64 * 1024;
export const MAX_UPLOADED_DOC_BYTES = 64 * 1024;

export const GEN3_USER_QUOTAS = {
  maxWorkspacesPerUser: 10,
  maxDocsPerWorkspace: 20,
  maxDocsPerUser: 50,
  maxUserStorageBytes: 2 * 1024 * 1024,
  maxDocBytes: MAX_UPLOADED_DOC_BYTES,
  maxSessionsPerUser: 30,
} as const;

export const ANALYZE_LIMITS = {
  maxBodyBytes: 512 * 1024,
  maxQueryChars: 2000,
  maxDocuments: 40,
  maxDocumentChars: MAX_UPLOADED_DOC_BYTES,
  maxDocumentBytes: MAX_UPLOADED_DOC_BYTES,
  maxTotalContentChars: 400_000,
  maxTotalLines: 10_000,
  maxHistoryItems: 40,
} as const;
