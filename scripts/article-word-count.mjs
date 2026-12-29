#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const targetArg = process.argv[2] || 'docs/submission-article.md';
const filePath = path.resolve(process.cwd(), targetArg);

if (!fs.existsSync(filePath)) {
  console.error(`File not found: ${filePath}`);
  process.exit(1);
}

const raw = fs.readFileSync(filePath, 'utf8');

// Strip unresolved author placeholders cleanly so only verified prose counts toward the 500+ word floor.
const placeholderPatterns = [
  /\[AUTHOR TO WRITE:[\s\S]*?\]/g,
  /\[AUTHOR TO FILL(?::[\s\S]*?)?\]/g,
  /\[AUTHOR TO CONFIRM(?::[\s\S]*?)?\]/g,
  /\[OPTIONAL_SRE_FEEDBACK:[\s\S]*?\]/g,
  /\[DEMO_VIDEO_URL\]/g,
  /PASTE_SCREENSHOT_\d+_URL/g,
];

let cleaned = raw;
let strippedBlocks = 0;

for (const pattern of placeholderPatterns) {
  const matches = cleaned.match(pattern);
  if (matches) {
    strippedBlocks += matches.length;
  }
  cleaned = cleaned.replace(pattern, ' ');
}

// Convert markdown links [label](url) to just label, strip image syntax and code fences/punctuation noise
const proseOnly = cleaned
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' ')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/```[\s\S]*?```/g, ' ')
  .replace(/`([^`]*)`/g, '$1')
  .replace(/https?:\/\/\S+/g, ' ')
  .replace(/[|>*#_~-]+/g, ' ');

const rawWords = raw.trim().split(/\s+/).filter(Boolean);
const verifiedWords = cleaned.trim().split(/\s+/).filter(Boolean);
const verifiedProseWords = proseOnly.trim().split(/\s+/).filter(Boolean);

console.log(
  JSON.stringify(
    {
      file: path.relative(process.cwd(), filePath).replace(/\\/g, '/'),
      strippedPlaceholderBlocks: strippedBlocks,
      totalWordsIncludingPlaceholders: rawWords.length,
      verifiedWordsExcludingPlaceholders: verifiedWords.length,
      verifiedProseWordsExcludingUrlsAndMarkdown: verifiedProseWords.length,
      meets500WordMinimum: verifiedProseWords.length >= 500,
    },
    null,
    2
  )
);
