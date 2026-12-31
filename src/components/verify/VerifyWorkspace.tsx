'use client';

import { ChangeEvent, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Info,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  buildVerifySafePrompt,
  formatRedactionCountSummary,
  MAX_VERIFY_AI_ANSWER_BYTES,
  MAX_VERIFY_LOG_BYTES,
  utf8ByteLength,
  VERIFY_GROUNDING_DISCLAIMER,
  VERIFY_REDACTION_DISCLAIMER,
  VerifyAnswerResult,
  VerifyClaimOutcome,
  verifyExternalAiAnswer,
} from '@/lib/verify/verifyAnswer';
import { cn, formatBytes, NO_FAILURE_SIGNATURE_MESSAGE } from '@/lib/utils';

const SIMULATED_SAMPLE_LOG = [
  '2026-12-18T06:10:01Z INFO token-service health=ok db_pool_idle=18/20 redis_ping_ms=2 user=oncall@example.org src=10.42.9.20',
  '2026-12-18T06:12:14Z ERROR token-service err="JWKSFetchTimeout: TLS handshake timeout connecting to idp-jwks.internal:443 after 8000ms" user=svc-auth@example.org',
  '2026-12-18T06:12:19Z CRITICAL envoy-edge upstream=token-service status=504 upstream_response_time=8004ms client_ip=198.51.100.44',
  '2026-12-18T06:12:25Z INFO health-checker errors=0 failed=0 status="no upstream timeout observed"',
].join('\n');

const REASON_LABELS: Record<VerifyClaimOutcome['reasonCode'], string> = {
  supported: 'supported',
  line_missing: 'line_missing',
  hash_mismatch: 'hash_mismatch',
  negated_line: 'negated_line',
  unrelated: 'unrelated',
  no_citation: 'no_citation',
};

export function VerifyWorkspace() {
  const [fileName, setFileName] = useState<string>('pasted-incident.log');
  const [question, setQuestion] = useState<string>(
    'What caused the outage, and what read-only checks should run next?'
  );
  const [rawLogText, setRawLogText] = useState<string>('');
  const [rawAiAnswerText, setRawAiAnswerText] = useState<string>('');
  const [copiedPrompt, setCopiedPrompt] = useState<boolean>(false);
  const [copyFailed, setCopyFailed] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [result, setResult] = useState<VerifyAnswerResult | null>(null);

  const promptData = useMemo(
    () =>
      buildVerifySafePrompt({
        rawLogText,
        fileName,
        question,
      }),
    [rawLogText, fileName, question]
  );

  const redactionSummary = useMemo(
    () => formatRedactionCountSummary(promptData.redactionCounts),
    [promptData.redactionCounts]
  );

  const aiAnswerBytes = useMemo(() => utf8ByteLength(rawAiAnswerText), [rawAiAnswerText]);
  const exceedsAiAnswerLimit = aiAnswerBytes > MAX_VERIFY_AI_ANSWER_BYTES;

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      if (utf8ByteLength(text) > MAX_VERIFY_LOG_BYTES) {
        setUploadError(
          `Uploaded file exceeds the ${formatBytes(MAX_VERIFY_LOG_BYTES)} limit (${formatBytes(utf8ByteLength(text))}). Trim the excerpt before continuing.`
        );
        return;
      }
      setFileName(file.name || 'uploaded-incident.log');
      setRawLogText(text);
      setResult(null);
    } catch {
      setUploadError('Could not read the selected file as UTF-8 text.');
    } finally {
      e.target.value = '';
    }
  }

  function handleLoadSampleLog() {
    setUploadError(null);
    setFileName('simulated-auth-504.log');
    setRawLogText(SIMULATED_SAMPLE_LOG);
    setResult(null);
  }

  async function handleCopySafePrompt() {
    setCopyFailed(false);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(promptData.copyReadyPrompt);
        setCopiedPrompt(true);
        window.setTimeout(() => setCopiedPrompt(false), 2000);
      } else {
        setCopyFailed(true);
      }
    } catch {
      setCopyFailed(true);
    }
  }

  function handleVerifyAnswer() {
    const verification = verifyExternalAiAnswer({
      rawLogText,
      rawAiAnswerText,
      fileName,
      question,
    });
    setResult(verification);
  }

  const canBuildPrompt = rawLogText.trim().length > 0 && !promptData.exceedsLogLimit;
  const canVerify =
    canBuildPrompt && rawAiAnswerText.trim().length > 0 && !exceedsAiAnswerLimit;

  return (
    <div className="min-h-dvh w-full bg-black text-[#f4f4f5]">
      <header className="sticky top-0 z-10 border-b border-white/[0.06] bg-black/90 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-4xl items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-xs font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.18] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Workspace</span>
            </Link>
            <span className="truncate font-sans text-sm font-medium text-[#f4f4f5]">
              Verify Mode
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/about"
              className="inline-flex shrink-0 items-center rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-xs font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.18] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              About
            </Link>
            <Link
              href="/benchmark"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-xs font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.18] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Benchmark</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-3 py-6 sm:px-6 sm:py-8">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/[0.08] px-2.5 py-0.5 font-sans text-[11px] font-medium text-emerald-300">
              Browser-only deterministic gate
            </span>
            <span className="font-sans text-xs text-[#b4b4bd]">
              No server LLM keys or uploads required
            </span>
          </div>
          <h1 className="font-sans text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-white">
            Verify an AI answer
          </h1>
          <p className="max-w-2xl font-sans text-sm leading-relaxed text-[#d4d4d8]">
            Redact logs locally, copy a line-tagged JSON prompt for any AI model you use, and run
            its JSON response through OpsTrace&apos;s citation gatekeeper.
          </p>
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/[0.08] px-3.5 py-2.5 text-xs leading-relaxed text-sky-200 flex items-start gap-2">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-sky-300" />
            <span>{VERIFY_GROUNDING_DISCLAIMER}</span>
          </div>
        </section>

        {/* Step 1: Log input */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#d4d4d8]" />
              <h2 className="font-sans text-base font-semibold text-white">
                1. Paste or upload incident logs
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleLoadSampleLog}
                className="inline-flex items-center rounded-md border border-white/[0.12] bg-black px-2.5 py-1 font-sans text-xs font-medium text-[#e4e4e7] transition-colors hover:border-white/[0.25] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                Load sample log
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/[0.12] bg-black px-2.5 py-1 font-sans text-xs font-medium text-[#e4e4e7] transition-colors hover:border-white/[0.25] hover:text-white focus-within:ring-2 focus-within:ring-white/40">
                <Upload className="h-3.5 w-3.5" />
                <span>Upload file</span>
                <input
                  type="file"
                  accept=".log,.txt,.json,.md,text/plain"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="verify-file-name"
                className="block font-sans text-xs font-medium text-[#d4d4d8]"
              >
                Artifact label
              </label>
              <input
                id="verify-file-name"
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                className="w-full rounded-lg border border-white/[0.12] bg-black px-3 py-2 font-mono text-xs text-[#f4f4f5] focus:border-white/40 focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="verify-question"
                className="block font-sans text-xs font-medium text-[#d4d4d8]"
              >
                Question for the external AI
              </label>
              <input
                id="verify-question"
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                className="w-full rounded-lg border border-white/[0.12] bg-black px-3 py-2 font-sans text-xs text-[#f4f4f5] focus:border-white/40 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="verify-log-input"
                className="font-sans text-xs font-medium text-[#d4d4d8]"
              >
                Raw incident logs (evaluated locally in your browser)
              </label>
              <span
                className={cn(
                  'font-mono text-xs',
                  promptData.exceedsLogLimit ? 'text-rose-300' : 'text-[#b4b4bd]'
                )}
              >
                {formatBytes(promptData.logBytes)} / {formatBytes(MAX_VERIFY_LOG_BYTES)} ·{' '}
                {rawLogText ? `${promptData.totalLines} lines` : '0 lines'}
              </span>
            </div>
            <textarea
              id="verify-log-input"
              rows={7}
              value={rawLogText}
              onChange={(e) => {
                setRawLogText(e.target.value);
                setResult(null);
              }}
              placeholder="Paste raw incident log lines here (max 64 KB)..."
              className="w-full rounded-xl border border-white/[0.12] bg-black p-3 font-mono text-xs leading-relaxed text-[#f4f4f5] placeholder:text-[#a1a1aa] focus:border-white/40 focus:outline-none"
            />
            {uploadError && <p className="font-sans text-xs text-rose-300">{uploadError}</p>}
            {promptData.exceedsLogLimit && (
              <p className="font-sans text-xs text-rose-300">
                Log input exceeds the {formatBytes(MAX_VERIFY_LOG_BYTES)} limit. Trim lines before
                copying or verifying.
              </p>
            )}
          </div>
        </section>

        {/* Step 2: Redact & copy safe prompt */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-300" />
              <h2 className="font-sans text-base font-semibold text-white">
                2. Redact &amp; copy safe prompt
              </h2>
            </div>
            <button
              type="button"
              disabled={!canBuildPrompt}
              onClick={() => void handleCopySafePrompt()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f4f5] px-3.5 py-1.5 font-sans text-xs font-medium text-black transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              {copiedPrompt ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Copied safe prompt</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy safe prompt</span>
                </>
              )}
            </button>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] px-3.5 py-2.5 space-y-1 text-xs">
            <p className="font-medium text-amber-200">{redactionSummary}</p>
            <p className="text-[#e4e4e7]">{VERIFY_REDACTION_DISCLAIMER}</p>
          </div>

          {copyFailed && (
            <p className="font-sans text-xs text-amber-300">
              Clipboard access was blocked by the browser. Select and copy the safe prompt preview
              below manually.
            </p>
          )}

          {canBuildPrompt ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <h3 className="font-sans text-xs font-medium text-[#d4d4d8]">
                  Redacted tagged lines ({promptData.totalLines})
                </h3>
                <pre
                  tabIndex={0}
                  aria-label="Redacted tagged lines preview"
                  className="max-h-48 overflow-auto rounded-xl border border-white/[0.08] bg-black p-3 font-mono text-xs leading-relaxed text-[#e4e4e7] whitespace-pre-wrap break-words focus:outline-none focus:ring-1 focus:ring-white/30"
                >
                  {promptData.taggedLinesPreview.join('\n')}
                </pre>
              </div>
              <details className="rounded-xl border border-white/[0.08] bg-black/70 p-3">
                <summary className="cursor-pointer font-sans text-xs font-medium text-[#d4d4d8] focus:outline-none">
                  Show full copy-ready prompt ({formatBytes(utf8ByteLength(promptData.copyReadyPrompt))})
                </summary>
                <pre
                  tabIndex={0}
                  aria-label="Full copy-ready prompt"
                  className="mt-2 max-h-60 overflow-auto rounded-lg border border-white/[0.06] bg-black p-3 font-mono text-[11px] leading-relaxed text-[#d4d4d8] whitespace-pre-wrap break-words focus:outline-none focus:ring-1 focus:ring-white/30"
                >
                  {promptData.copyReadyPrompt}
                </pre>
              </details>
            </div>
          ) : (
            <p className="font-sans text-xs text-[#b4b4bd]">
              Paste or load a log above (up to {formatBytes(MAX_VERIFY_LOG_BYTES)}) to generate the
              redacted `[L#hash]` prompt preview.
            </p>
          )}
        </section>

        {/* Step 3: Paste AI JSON answer */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-sans text-base font-semibold text-white">
              3. Paste AI JSON response
            </h2>
            <span
              className={cn(
                'font-mono text-xs',
                exceedsAiAnswerLimit ? 'text-rose-300' : 'text-[#b4b4bd]'
              )}
            >
              {formatBytes(aiAnswerBytes)} / {formatBytes(MAX_VERIFY_AI_ANSWER_BYTES)}
            </span>
          </div>

          <p className="font-sans text-xs leading-relaxed text-[#d4d4d8]">
            Paste the model&apos;s raw JSON output (`verdict`, `causes[]`, `commands[]`).
            Verification runs deterministically in your browser and makes zero network calls.
          </p>

          <div className="space-y-1.5">
            <label
              htmlFor="verify-ai-json-input"
              className="block font-sans text-xs font-medium text-[#d4d4d8]"
            >
              AI answer JSON (max 16 KB)
            </label>
            <textarea
              id="verify-ai-json-input"
              rows={7}
              value={rawAiAnswerText}
              onChange={(e) => setRawAiAnswerText(e.target.value)}
              placeholder='{"verdict":"grounded","causes":[{"claim":"...","citations":[{"line_id":"L2#...","snippetHash":"..."}]}],"commands":["kubectl get pods"]}'
              className="w-full rounded-xl border border-white/[0.12] bg-black p-3 font-mono text-xs leading-relaxed text-[#f4f4f5] placeholder:text-[#a1a1aa] focus:border-white/40 focus:outline-none"
            />
            {exceedsAiAnswerLimit && (
              <p className="font-sans text-xs text-rose-300">
                AI answer exceeds the {formatBytes(MAX_VERIFY_AI_ANSWER_BYTES)} limit.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!canVerify}
              onClick={handleVerifyAnswer}
              className="inline-flex items-center gap-2 rounded-full bg-[#f4f4f5] px-5 py-2 font-sans text-xs font-medium text-black transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Verify AI answer</span>
            </button>
          </div>
        </section>

        {/* Step 4: Verification output */}
        <div aria-live="polite" className="space-y-4">
        {result && (
          <section className="rounded-2xl border border-white/[0.1] bg-[#111113] p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-sans text-base font-semibold text-white">
                4. Verification gate output
              </h2>
              <span
                className={cn(
                  'inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-xs font-medium',
                  result.finalVerdict === 'grounded'
                    ? 'border-emerald-500/40 bg-emerald-500/[0.1] text-emerald-300'
                    : result.finalVerdict === 'no_failure_signature_found'
                      ? 'border-amber-500/40 bg-amber-500/[0.1] text-amber-200'
                      : 'border-rose-500/40 bg-rose-500/[0.1] text-rose-200'
                )}
              >
                {result.finalVerdict}
              </span>
            </div>

            <div className="rounded-xl border border-sky-500/30 bg-sky-500/[0.08] px-3.5 py-2.5 text-xs text-sky-200">
              {VERIFY_GROUNDING_DISCLAIMER}
            </div>

            {!result.ok && result.parseError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/[0.1] px-3.5 py-3 text-xs text-rose-200 flex items-start gap-2">
                <XCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-300" />
                <span>{result.parseError}</span>
              </div>
            )}

            {result.finalVerdict === 'no_failure_signature_found' ? (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-200">
                {NO_FAILURE_SIGNATURE_MESSAGE} ({result.totalLinesScanned} lines scanned.)
              </div>
            ) : result.finalVerdict === 'insufficient_evidence' ? (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-200">
                Refused to present a grounded root cause: {result.supportedCount} of{' '}
                {result.claimedCount} claim(s) survived citation checks ({result.totalLinesScanned}{' '}
                lines scanned).
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/[0.08] px-3.5 py-2.5 text-xs text-emerald-200">
                {result.supportedCount} claim(s) matched exact redacted source lines and FNV-1a
                digests ({result.totalLinesScanned} lines scanned).
              </div>
            )}

            <div className="rounded-xl border border-white/[0.08] bg-black p-4 space-y-2">
              <h3 className="font-sans text-xs font-semibold uppercase tracking-wide text-[#d4d4d8]">
                What the model claimed vs. what survived
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
                <div className="rounded-lg border border-white/[0.06] bg-[#111113] p-2.5">
                  <div className="text-[#b4b4bd]">Verdict check</div>
                  <div className="mt-1 font-mono text-[#f4f4f5] break-all">
                    {result.modelReportedVerdict ?? 'unparsed'} -&gt; {result.finalVerdict}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-[#111113] p-2.5">
                  <div className="text-[#b4b4bd]">Claims</div>
                  <div className="mt-1 font-mono text-[#f4f4f5]">
                    {result.claimedCount} claimed · {result.supportedCount} supported ·{' '}
                    {result.strippedCount} stripped
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-[#111113] p-2.5">
                  <div className="text-[#b4b4bd]">Commands</div>
                  <div className="mt-1 font-mono text-[#f4f4f5]">
                    {result.allowedCommandCount} allowed · {result.blockedCommandCount} blocked
                  </div>
                </div>
              </div>
            </div>

            {result.claims.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-sans text-sm font-semibold text-white">Claim-by-claim audit</h3>
                <ul className="space-y-2.5">
                  {result.claims.map((claim) => (
                    <li
                      key={`${claim.index}-${claim.reasonCode}`}
                      className="rounded-xl border border-white/[0.08] bg-black p-3.5 space-y-2 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-sans text-xs font-medium text-[#d4d4d8]">
                          Claim #{claim.index}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium',
                              claim.status === 'supported'
                                ? 'border-emerald-500/40 bg-emerald-500/[0.1] text-emerald-300'
                                : 'border-rose-500/40 bg-rose-500/[0.1] text-rose-200'
                            )}
                          >
                            {claim.status === 'supported' ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <ShieldAlert className="h-3 w-3" />
                            )}
                            <span>{claim.status}</span>
                          </span>
                          <span className="inline-flex items-center rounded-full border border-white/[0.14] bg-[#111113] px-2 py-0.5 font-mono text-[11px] text-[#e4e4e7]">
                            {REASON_LABELS[claim.reasonCode]}
                          </span>
                        </div>
                      </div>

                      <p className="font-sans text-xs leading-relaxed text-[#f4f4f5] break-words">
                        {claim.claim}
                      </p>
                      <p className="font-sans text-xs text-[#b4b4bd] break-words">
                        {claim.reasonDetail}
                      </p>

                      {claim.citedRefs.length > 0 && (
                        <div className="space-y-1">
                          <div className="font-sans text-[11px] font-medium text-[#d4d4d8]">
                            Model citations:
                          </div>
                          <ul className="space-y-1 font-mono text-[11px] text-[#d4d4d8]">
                            {claim.citedRefs.map((ref, idx) => (
                              <li key={`${idx}-${ref.line_id}`} className="break-all">
                                {ref.mappedFromTag ? `[${ref.mappedFromTag}] -> ` : ''}
                                {ref.line_id} ({ref.snippetHash || 'no snippetHash'})
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {claim.verifiedCitations.length > 0 && (
                        <div className="space-y-1">
                          <div className="font-sans text-[11px] font-medium text-emerald-300">
                            Verified redacted excerpt:
                          </div>
                          {claim.verifiedCitations.map((cit) => (
                            <pre
                              key={cit.id}
                              tabIndex={0}
                              aria-label={`Verified excerpt ${cit.line_id}`}
                              className="overflow-x-auto rounded-lg border border-emerald-500/20 bg-[#09090b] p-2 font-mono text-[11px] text-[#e4e4e7] whitespace-pre-wrap break-words focus:outline-none focus:ring-1 focus:ring-white/30"
                            >
                              {cit.line_id}: {cit.excerpt}
                            </pre>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.commands.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="font-sans text-sm font-semibold text-white">
                  Read-only command allowlist check
                </h3>
                <ul className="space-y-2">
                  {result.commands.map((cmd, idx) => (
                    <li
                      key={`${idx}-${cmd.status}`}
                      className="rounded-xl border border-white/[0.08] bg-black p-3 space-y-1.5 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium',
                            cmd.status === 'allowed'
                              ? 'border-emerald-500/40 bg-emerald-500/[0.1] text-emerald-300'
                              : 'border-rose-500/40 bg-rose-500/[0.1] text-rose-200'
                          )}
                        >
                          {cmd.status}
                        </span>
                        <span className="font-sans text-[11px] text-[#b4b4bd]">{cmd.reason}</span>
                      </div>
                      <code className="block overflow-x-auto font-mono text-xs text-[#f4f4f5] whitespace-pre-wrap break-words">
                        {cmd.command}
                      </code>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.tagResolutionNotes.length > 0 && (
              <details className="rounded-xl border border-white/[0.08] bg-black p-3">
                <summary className="cursor-pointer font-sans text-xs font-medium text-[#d4d4d8]">
                  Short-tag resolution details ({result.tagResolutionNotes.length})
                </summary>
                <ul className="mt-2 space-y-1 font-mono text-[11px] text-[#b4b4bd]">
                  {result.tagResolutionNotes.map((note, idx) => (
                    <li key={idx} className="break-all">
                      {note}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}
        </div>
      </main>
    </div>
  );
}
