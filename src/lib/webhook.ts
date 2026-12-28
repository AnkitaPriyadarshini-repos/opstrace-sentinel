export type WebhookFormat = 'auto' | 'slack' | 'discord' | 'telegram' | 'generic';

export const ALLOWED_WEBHOOK_HOSTS = new Set<string>([
  'hooks.slack.com',
  'discord.com',
  'discordapp.com',
  'api.telegram.org',
]);

export function isAllowedWebhookHost(hostname: string): boolean {
  return ALLOWED_WEBHOOK_HOSTS.has(hostname.trim().toLowerCase());
}

export function isDisallowedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // Block RFC1918 & link-local IPv4 ranges against SSRF
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, aStr, bStr] = ipv4Match;
    const a = Number(aStr);
    const b = Number(bStr);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }

  return false;
}

export function resolveWebhookFormat(
  hostname: string,
  requested?: WebhookFormat
): Exclude<WebhookFormat, 'auto'> {
  if (requested && requested !== 'auto') {
    return requested;
  }
  const lower = hostname.toLowerCase();
  if (lower.includes('hooks.slack.com')) return 'slack';
  if (lower.includes('discord.com') || lower.includes('discordapp.com')) return 'discord';
  if (lower.includes('api.telegram.org')) return 'telegram';
  return 'generic';
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 18)}\n...(truncated)`;
}

export function buildWebhookPayload(
  format: Exclude<WebhookFormat, 'auto'>,
  title: string,
  markdown: string
): Record<string, unknown> {
  if (format === 'slack') {
    return {
      text: truncateText(`*${title}*\n\n${markdown}`, 3500),
    };
  }
  if (format === 'discord') {
    return {
      content: truncateText(`**${title}**\n\n${markdown}`, 1900),
    };
  }
  if (format === 'telegram') {
    return {
      text: truncateText(`${title}\n\n${markdown}`, 3800),
      disable_web_page_preview: true,
    };
  }
  return {
    source: 'opstrace-sentinel',
    dispatchedAt: new Date().toISOString(),
    title,
    markdown,
  };
}
