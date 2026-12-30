import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildContentSecurityPolicy, resolveExactBackendOrigin } from '@/lib/security/csp';
import {
  getVerdictDisplayLabel,
  NO_FAILURE_SIGNATURE_BADGE_LABEL,
  NO_FAILURE_SIGNATURE_MESSAGE,
  resolveUiVerdictLabel,
} from '@/lib/utils';

const POSITIVE_HEALTH_PATTERNS: RegExp[] = [
  /\bhealthy\b/i,
  /\ball clear\b/i,
  /\bno issues\b/i,
  /\bOK\b/,
];

function stripExactNegatedMessage(text: string): string {
  return text.split(NO_FAILURE_SIGNATURE_MESSAGE).join('');
}

describe('no_failure_signature_found shared wording & CSP origin guard', () => {
  it('uses the exact shared NO_FAILURE_SIGNATURE_MESSAGE across all verdict helpers and UI surfaces', () => {
    expect(NO_FAILURE_SIGNATURE_MESSAGE).toBe(
      'No known failure signature matched. This is not evidence that the system is healthy.'
    );

    const surfaceOutputs = [
      getVerdictDisplayLabel('no_failure_signature_found', 'local-engine'),
      getVerdictDisplayLabel('no_failure_signature_found', 'bedrock'),
      resolveUiVerdictLabel({ verdict: 'no_failure_signature_found', engineUsed: 'local-engine' }),
      resolveUiVerdictLabel({ verdict: 'no_failure_signature_found', engineUsed: 'bedrock' }),
      NO_FAILURE_SIGNATURE_BADGE_LABEL,
    ];

    for (const label of surfaceOutputs.slice(0, 4)) {
      expect(label).toBe(NO_FAILURE_SIGNATURE_MESSAGE);
    }

    for (const text of surfaceOutputs) {
      const residual = stripExactNegatedMessage(text);
      for (const rx of POSITIVE_HEALTH_PATTERNS) {
        expect(residual).not.toMatch(rx);
      }
    }

    const badgeFile = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ui/Badge.tsx'),
      'utf8'
    );
    const chatFile = fs.readFileSync(
      path.join(process.cwd(), 'src/components/incident/IncidentChat.tsx'),
      'utf8'
    );
    const storyFile = fs.readFileSync(
      path.join(process.cwd(), 'src/components/incident/StoryFlow.tsx'),
      'utf8'
    );
    const sidebarFile = fs.readFileSync(
      path.join(process.cwd(), 'src/components/layout/Sidebar.tsx'),
      'utf8'
    );
    expect(badgeFile).toContain('NO_FAILURE_SIGNATURE_BADGE_LABEL');
    expect(badgeFile).toContain('NO_FAILURE_SIGNATURE_MESSAGE');
    expect(chatFile).toContain('NO_FAILURE_SIGNATURE_MESSAGE');
    expect(storyFile).toContain('NO_FAILURE_SIGNATURE_MESSAGE');
    expect(sidebarFile).toContain('NO_FAILURE_SIGNATURE_MESSAGE');
  });

  it('derives the exact backend origin in connect-src without using *.amplify.app wildcards', () => {
    const prodOrigin = resolveExactBackendOrigin({
      NODE_ENV: 'production',
      AMPLIFY_BACKEND_URL: 'https://opstrace-sentinel.backend.amplify.app/rest',
    });
    const previewOrigin = resolveExactBackendOrigin({
      NODE_ENV: 'production',
      AMPLIFY_BACKEND_URL: 'https://source-upload-918e94--opstrace-sentinel.backend.amplify.app',
    });

    expect(prodOrigin).toBe('https://opstrace-sentinel.backend.amplify.app');
    expect(previewOrigin).toBe(
      'https://source-upload-918e94--opstrace-sentinel.backend.amplify.app'
    );

    const csp = buildContentSecurityPolicy({
      isProd: true,
      env: {
        NODE_ENV: 'production',
        AMPLIFY_BACKEND_URL: 'https://opstrace-sentinel.backend.amplify.app',
      },
    });
    expect(csp).toContain('connect-src');
    expect(csp).toContain('https://opstrace-sentinel.backend.amplify.app');
    expect(csp).not.toContain('*.amplify.app');
    expect(csp).not.toContain('*.amazonaws.com');
    expect(csp).not.toContain('*.amplifyapp.com');
    expect(csp).not.toContain('*.amplify.aws');
  });
});
