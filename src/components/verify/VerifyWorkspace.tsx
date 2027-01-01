'use client';

import { ChangeEvent, useMemo, useState, useSyncExternalStore } from 'react';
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
  buildEscalationItemFromVerify,
  loadEscalationQueue,
  saveEscalationQueue,
  upsertEscalationItem,
} from '@/lib/incident/escalationQueue';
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

const subscribeHydration = () => () => {};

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
  const [escalatedLocal, setEscalatedLocal] = useState<boolean>(false);
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false
  );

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
    setEscalatedLocal(false);
  }

  function handleEscalateLocal() {
    if (!result) return;
    const item = buildEscalationItemFromVerify({
      fileName,
      question,
      result,
    });
    const nextQueue = upsertEscalationItem(loadEscalationQueue(), item);
    saveEscalationQueue(nextQueue);
    setEscalatedLocal(true);
  }

  const canBuildPrompt = rawLogText.trim().length > 0 && !promptData.exceedsLogLimit;
  const canVerify =
    canBuildPrompt && rawAiAnswerText.trim().length > 0 && !exceedsAiAnswerLimit;

  return (
    <div
      data-hydrated={hydrated ? 'true' : 'false'}
      className="min-h-dvh w-full bg-[#F6F5F1] text-[#171715]"
    >
      <header className="sticky top-0 z-10 border-b border-[#D6D3CB] bg-[#EFECE6]/95 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-4xl items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Workspace</span>
            </Link>
            <span className="truncate font-sans text-sm font-semibold text-[#171715]">
              Verify Mode
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/about"
              className="inline-flex shrink-0 items-center rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
            >
              About
            </Link>
            <Link
              href="/benchmark"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
            >
              <BarChart3 className="h-3.5 w-3.5 text-[#166534]" />
              <span>Benchmark</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-3 py-6 sm:px-6 sm:py-8">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#625F58]">
            <span className="inline-flex items-center rounded-[2px] border border-[#166534]/35 bg-[#F0FDF4] px-2 py-0.5 font-medium text-[#166534]">
              Browser-only deterministic gate
            </span>
            <span>No server LLM keys or uploads required</span>
          </div>
          <h1 className="font-sans text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[#171715]">
            Verify an AI answer
          </h1>
          <p className="max-w-2xl font-sans text-sm leading-relaxed text-[#57554E]">
            Redact logs locally, copy a line-tagged JSON prompt for any AI model you use, and run
            its JSON response through OpsTrace&apos;s citation gatekeeper.
          </p>
          <div className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-3.5 py-2.5 text-xs leading-relaxed text-[#171715] flex items-start gap-2">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-[#57554E]" />
            <span>{VERIFY_GROUNDING_DISCLAIMER}</span>
          </div>
        </section>

        {/* Step 1: Log input */}
        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#57554E]" />
              <h2 className="font-sans text-base font-semibold text-[#171715]">
                1. Paste or upload incident logs
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!hydrated}
                onClick={handleLoadSampleLog}
                className="inline-flex items-center rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] transition-colors hover:border-[#171715] hover:bg-[#EFECE6] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
              >
                Load sample log
              </button>
              <label
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-2.5 py-1 font-sans text-xs font-medium text-[#171715] transition-colors focus-within:ring-2 focus-within:ring-[#171715]',
                  hydrated
                    ? 'cursor-pointer hover:border-[#171715] hover:bg-[#EFECE6]'
                    : 'cursor-not-allowed opacity-50'
                )}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload file</span>
                <input
                  type="file"
                  accept=".log,.txt,.json,.md,text/plain"
                  disabled={!hydrated}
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
                className="block font-sans text-xs font-medium text-[#57554E]"
              >
                Artifact label
              </label>
              <input
                id="verify-file-name"
                type="text"
                disabled={!hydrated}
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 font-mono text-xs text-[#171715] disabled:cursor-not-allowed disabled:opacity-60 focus:border-[#171715] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="verify-question"
                className="block font-sans text-xs font-medium text-[#57554E]"
              >
                Question for the external AI
              </label>
              <input
                id="verify-question"
                type="text"
                disabled={!hydrated}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] px-3 py-2 font-sans text-xs text-[#171715] disabled:cursor-not-allowed disabled:opacity-60 focus:border-[#171715] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="verify-log-input"
                className="font-sans text-xs font-medium text-[#57554E]"
              >
                Raw incident logs (evaluated locally in your browser)
              </label>
              <span
                className={cn(
                  'font-mono text-xs',
                  promptData.exceedsLogLimit ? 'text-[#B91C1C]' : 'text-[#625F58]'
                )}
              >
                {formatBytes(promptData.logBytes)} / {formatBytes(MAX_VERIFY_LOG_BYTES)} ·{' '}
                {rawLogText ? `${promptData.totalLines} lines` : '0 lines'}
              </span>
            </div>
            <textarea
              id="verify-log-input"
              rows={7}
              disabled={!hydrated}
              value={rawLogText}
              onChange={(e) => {
                setRawLogText(e.target.value);
                setResult(null);
              }}
              placeholder="Paste raw incident log lines here (max 64 KB)..."
              className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 font-mono text-xs leading-relaxed text-[#171715] placeholder:text-[#625F58] disabled:cursor-not-allowed disabled:opacity-60 focus:border-[#171715] focus:outline-none"
            />
            {uploadError && <p className="font-sans text-xs text-[#B91C1C]">{uploadError}</p>}
            {promptData.exceedsLogLimit && (
              <p className="font-sans text-xs text-[#B91C1C]">
                Log input exceeds the {formatBytes(MAX_VERIFY_LOG_BYTES)} limit. Trim lines before
                copying or verifying.
              </p>
            )}
          </div>
        </section>

        {/* Step 2: Redact & copy safe prompt */}
        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#166534]" />
              <h2 className="font-sans text-base font-semibold text-[#171715]">
                2. Redact &amp; copy safe prompt
              </h2>
            </div>
            <button
              type="button"
              disabled={!hydrated || !canBuildPrompt}
              onClick={() => void handleCopySafePrompt()}
              className="inline-flex items-center gap-1.5 rounded-[2px] bg-[#171715] px-3.5 py-1.5 font-sans text-xs font-medium text-[#F6F5F1] transition-colors hover:bg-[#2F2E2A] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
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

          <div className="rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-3.5 py-2.5 space-y-1 text-xs">
            <p className="font-medium text-[#9A3412]">{redactionSummary}</p>
            <p className="text-[#57554E]">{VERIFY_REDACTION_DISCLAIMER}</p>
          </div>

          {copyFailed && (
            <p className="font-sans text-xs text-[#9A3412]">
              Clipboard access was blocked by the browser. Select and copy the safe prompt preview
              below manually.
            </p>
          )}

          {canBuildPrompt ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <h3 className="font-sans text-xs font-medium text-[#57554E]">
                  Redacted tagged lines ({promptData.totalLines})
                </h3>
                <pre
                  tabIndex={0}
                  aria-label="Redacted tagged lines preview"
                  className="max-h-48 overflow-auto rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6]/55 p-3 font-mono text-xs leading-relaxed text-[#171715] whitespace-pre-wrap break-words focus:outline-none focus:ring-2 focus:ring-[#171715]"
                >
                  {promptData.taggedLinesPreview.join('\n')}
                </pre>
              </div>
              <details className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3">
                <summary className="cursor-pointer font-sans text-xs font-medium text-[#171715] focus:outline-none">
                  Show full copy-ready prompt ({formatBytes(utf8ByteLength(promptData.copyReadyPrompt))})
                </summary>
                <pre
                  tabIndex={0}
                  aria-label="Full copy-ready prompt"
                  className="mt-2 max-h-60 overflow-auto rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-3 font-mono text-[11px] leading-relaxed text-[#171715] whitespace-pre-wrap break-words focus:outline-none focus:ring-2 focus:ring-[#171715]"
                >
                  {promptData.copyReadyPrompt}
                </pre>
              </details>
            </div>
          ) : (
            <p className="font-sans text-xs text-[#625F58]">
              Paste or load a log above (up to {formatBytes(MAX_VERIFY_LOG_BYTES)}) to generate the
              redacted `[L#hash]` prompt preview.
            </p>
          )}
        </section>

        {/* Step 3: Paste AI JSON answer */}
        <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-sans text-base font-semibold text-[#171715]">
              3. Paste AI JSON response
            </h2>
            <span
              className={cn(
                'font-mono text-xs',
                exceedsAiAnswerLimit ? 'text-[#B91C1C]' : 'text-[#625F58]'
              )}
            >
              {formatBytes(aiAnswerBytes)} / {formatBytes(MAX_VERIFY_AI_ANSWER_BYTES)}
            </span>
          </div>

          <p className="font-sans text-xs leading-relaxed text-[#57554E]">
            Paste the model&apos;s raw JSON output (`verdict`, `causes[]`, `commands[]`).
            Verification runs deterministically in your browser and makes zero network calls.
          </p>

          <div className="space-y-1.5">
            <label
              htmlFor="verify-ai-json-input"
              className="block font-sans text-xs font-medium text-[#57554E]"
            >
              AI answer JSON (max 16 KB)
            </label>
            <textarea
              id="verify-ai-json-input"
              rows={7}
              disabled={!hydrated}
              value={rawAiAnswerText}
              onChange={(e) => setRawAiAnswerText(e.target.value)}
              placeholder='{"verdict":"grounded","causes":[{"claim":"...","citations":[{"line_id":"L2#...","snippetHash":"..."}]}],"commands":["kubectl get pods"]}'
              className="w-full rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 font-mono text-xs leading-relaxed text-[#171715] placeholder:text-[#625F58] disabled:cursor-not-allowed disabled:opacity-60 focus:border-[#171715] focus:outline-none"
            />
            {exceedsAiAnswerLimit && (
              <p className="font-sans text-xs text-[#B91C1C]">
                AI answer exceeds the {formatBytes(MAX_VERIFY_AI_ANSWER_BYTES)} limit.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!hydrated || !canVerify}
              onClick={handleVerifyAnswer}
              className="inline-flex items-center gap-2 rounded-[2px] bg-[#171715] px-5 py-2 font-sans text-xs font-medium text-[#F6F5F1] transition-colors hover:bg-[#2F2E2A] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171715]"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Verify AI answer</span>
            </button>
          </div>
        </section>

        {/* Step 4: Verification output */}
        <div aria-live="polite" className="space-y-4">
        {result && (
          <section className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-sans text-base font-semibold text-[#171715]">
                4. Verification gate output
              </h2>
              <span
                className={cn(
                  'inline-flex items-center rounded-[2px] border px-2.5 py-0.5 font-mono text-xs font-medium',
                  result.finalVerdict === 'grounded'
                    ? 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534]'
                    : result.finalVerdict === 'no_failure_signature_found'
                      ? 'border-[#9A3412]/35 bg-[#FFFBEB] text-[#9A3412]'
                      : 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]'
                )}
              >
                {result.finalVerdict}
              </span>
            </div>

            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#EFECE6] px-3.5 py-2.5 text-xs text-[#171715]">
              {VERIFY_GROUNDING_DISCLAIMER}
            </div>

            {!result.ok && result.parseError && (
              <div className="rounded-[2px] border border-[#B91C1C]/40 bg-[#FEF2F2] px-3.5 py-3 text-xs text-[#B91C1C] flex items-start gap-2">
                <XCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#B91C1C]" />
                <span>{result.parseError}</span>
              </div>
            )}

            {result.finalVerdict === 'no_failure_signature_found' ? (
              <div className="rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#9A3412]">
                {NO_FAILURE_SIGNATURE_MESSAGE} ({result.totalLinesScanned} lines scanned.)
              </div>
            ) : result.finalVerdict === 'insufficient_evidence' ? (
              <div className="rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#9A3412]">
                Refused to present a grounded root cause: {result.supportedCount} of{' '}
                {result.claimedCount} claim(s) survived citation checks ({result.totalLinesScanned}{' '}
                lines scanned).
              </div>
            ) : (
              <div className="rounded-[2px] border border-[#166534]/40 bg-[#F0FDF4] px-3.5 py-2.5 text-xs text-[#166534]">
                {result.supportedCount} claim(s) matched exact redacted source lines and FNV-1a
                digests ({result.totalLinesScanned} lines scanned).
              </div>
            )}

            {(result.finalVerdict !== 'grounded' || result.strippedCount > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#9A3412]/35 bg-[#FFFBEB] px-3.5 py-2.5 text-xs">
                <span className="text-[#9A3412]">
                  {escalatedLocal
                    ? 'Routed to On-Call Escalation Queue in local browser storage (0 network calls).'
                    : 'Unsupported or low-confidence claim caught — route this trace to the On-Call Escalation Queue?'}
                </span>
                <button
                  type="button"
                  onClick={handleEscalateLocal}
                  disabled={escalatedLocal}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border border-[#9A3412]/40 bg-[#FFFFFF] px-2.5 py-1 font-sans text-xs font-medium text-[#9A3412] transition-colors hover:border-[#9A3412] disabled:opacity-60"
                >
                  {escalatedLocal ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#166534]" />
                      <span className="text-[#166534]">Added to Queue</span>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>Route to On-Call Queue</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-4 space-y-2">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wide text-[#57554E]">
                What the model claimed vs. what survived
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
                <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-2.5">
                  <div className="text-[#625F58]">Verdict check</div>
                  <div className="mt-1 font-mono text-[#171715] break-all">
                    {result.modelReportedVerdict ?? 'unparsed'} -&gt; {result.finalVerdict}
                  </div>
                </div>
                <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-2.5">
                  <div className="text-[#625F58]">Claims</div>
                  <div className="mt-1 font-mono text-[#171715]">
                    {result.claimedCount} claimed · {result.supportedCount} supported ·{' '}
                    {result.strippedCount} stripped
                  </div>
                </div>
                <div className="rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] p-2.5">
                  <div className="text-[#625F58]">Commands</div>
                  <div className="mt-1 font-mono text-[#171715]">
                    {result.allowedCommandCount} allowed · {result.blockedCommandCount} blocked
                  </div>
                </div>
              </div>
            </div>

            {result.claims.length > 0 && (
              <div className="space-y-3">
                <h3 className="font-sans text-sm font-semibold text-[#171715]">Claim-by-claim audit</h3>
                <ul className="space-y-2.5">
                  {result.claims.map((claim) => (
                    <li
                      key={`${claim.index}-${claim.reasonCode}`}
                      className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3.5 space-y-2 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-sans text-xs font-semibold text-[#171715]">
                          Claim #{claim.index}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 font-mono text-[11px] font-medium',
                              claim.status === 'supported'
                                ? 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534]'
                                : 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]'
                            )}
                          >
                            {claim.status === 'supported' ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <ShieldAlert className="h-3 w-3" />
                            )}
                            <span>{claim.status}</span>
                          </span>
                          <span className="inline-flex items-center rounded-[2px] border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 font-mono text-[11px] text-[#171715]">
                            {REASON_LABELS[claim.reasonCode]}
                          </span>
                        </div>
                      </div>

                      <p className="font-sans text-xs leading-relaxed text-[#171715] break-words">
                        {claim.claim}
                      </p>
                      <p className="font-sans text-xs text-[#57554E] break-words">
                        {claim.reasonDetail}
                      </p>

                      {claim.citedRefs.length > 0 && (
                        <div className="space-y-1">
                          <div className="font-sans text-[11px] font-medium text-[#57554E]">
                            Model citations:
                          </div>
                          <ul className="space-y-1 font-mono text-[11px] text-[#57554E]">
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
                          <div className="font-sans text-[11px] font-medium text-[#166534]">
                            Verified redacted excerpt:
                          </div>
                          {claim.verifiedCitations.map((cit) => (
                            <pre
                              key={cit.id}
                              tabIndex={0}
                              aria-label={`Verified excerpt ${cit.line_id}`}
                              className="overflow-x-auto rounded-[2px] border border-[#166534]/35 bg-[#FFFFFF] p-2 font-mono text-[11px] text-[#171715] whitespace-pre-wrap break-words focus:outline-none focus:ring-2 focus:ring-[#171715]"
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
                <h3 className="font-sans text-sm font-semibold text-[#171715]">
                  Read-only command allowlist check
                </h3>
                <ul className="space-y-2">
                  {result.commands.map((cmd, idx) => (
                    <li
                      key={`${idx}-${cmd.status}`}
                      className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3 space-y-1.5 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-[2px] border px-2 py-0.5 font-mono text-[11px] font-medium',
                            cmd.status === 'allowed'
                              ? 'border-[#166534]/40 bg-[#F0FDF4] text-[#166534]'
                              : 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]'
                          )}
                        >
                          {cmd.status}
                        </span>
                        <span className="font-sans text-[11px] text-[#57554E]">{cmd.reason}</span>
                      </div>
                      <code className="block overflow-x-auto font-mono text-xs text-[#171715] whitespace-pre-wrap break-words">
                        {cmd.command}
                      </code>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.tagResolutionNotes.length > 0 && (
              <details className="rounded-[2px] border border-[#D6D3CB] bg-[#F6F5F1] p-3">
                <summary className="cursor-pointer font-sans text-xs font-medium text-[#171715]">
                  Short-tag resolution details ({result.tagResolutionNotes.length})
                </summary>
                <ul className="mt-2 space-y-1 font-mono text-[11px] text-[#57554E]">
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
