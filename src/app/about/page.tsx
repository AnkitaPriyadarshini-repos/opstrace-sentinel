import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, BarChart3, DollarSign, Layers, ShieldAlert, ShieldCheck } from 'lucide-react';
import { BENCHMARK_METRICS } from '@/data/benchmarkScorecard';
import { TOTAL_VITEST_SUITES, TOTAL_VITEST_TESTS } from '@/lib/verify/testCounts';

export const metadata: Metadata = {
  title: 'About — OpsTrace Sentinel',
  description:
    'Architecture, deterministic citation verification, real AWS Amplify Gen 3 cost breakdown, and honest engineering limits of OpsTrace Sentinel.',
};

export default function AboutPage() {
  return (
    <div className="min-h-dvh w-full bg-black text-[#f4f4f5]">
      <header className="sticky top-0 z-10 border-b border-white/[0.06] bg-black/90 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-xs font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.18] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Workspace</span>
            </Link>
            <span className="truncate font-sans text-sm font-medium text-[#f4f4f5]">
              About OpsTrace Sentinel
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/verify"
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-xs font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.18] hover:text-white"
            >
              <span>Verify</span>
            </Link>
            <Link
              href="/benchmark"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#111113] px-2.5 py-1 font-sans text-xs font-medium text-[#d4d4d8] transition-colors hover:border-white/[0.18] hover:text-white"
            >
              <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Scorecard</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <section className="space-y-3">
          <h1 className="font-sans text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-white">
            Architecture, Proof, Real Cost &amp; Honest Limits
          </h1>
          <p className="max-w-2xl font-sans text-sm leading-relaxed text-[#a1a1aa]">
            OpsTrace Sentinel is a refusal-first incident triage workspace built for on-call SREs
            and platform engineers. Instead of inventing a confident fix when outage logs are
            incomplete, it validates every claimed line against workspace artifacts and generates
            read-only diagnostic commands so engineers collect missing telemetry first.
          </p>
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-sky-400" />
            <h2 className="font-sans text-sm font-semibold text-white">System Architecture</h2>
          </div>
          <ul className="space-y-2 font-sans text-xs leading-relaxed text-[#d4d4d8] list-disc pl-5">
            <li>
              <strong className="text-white">Frontend &amp; SSR APIs:</strong> Next.js 16 App Router
              deployed on AWS Amplify Gen 3 (`ap-southeast-2`), enforcing strict CSP, HSTS, and
              frame/type-sniffing headers.
            </li>
            <li>
              <strong className="text-white">Deterministic Forensics &amp; Gatekeeper:</strong>{' '}
              Public-doc declarative rule pack (`DECLARATIVE_SIGNATURE_PACK`) guarded by
              `hasPositiveFailureEvidence`, 3-way verdicts (`grounded`, `insufficient_evidence`,
              `no_failure_signature_found` — rendered explicitly as{' '}
              <em>&ldquo;No known failure signature matched. This is not evidence that the system is healthy.&rdquo;</em>), exact{' '}
              `line_id` + `snippetHash` verification
              (`validator.ts` / `enforceGroundedOutput`), and a strict read-only command allowlist.
            </li>
            <li>
              <strong className="text-white">AWS Amplify Gen 3 Persistence &amp; Auth:</strong>{' '}
              PostgreSQL 16 tables with per-user Row Level Security (`(select auth.uid()) = owner_id`),
              Better Auth session cookies (`HttpOnly`, `Secure`, `SameSite=Lax`), quota triggers, and
              SSRF-guarded outbound webhook dispatch (`POST /api/dispatch`).
            </li>
            <li>
              <strong className="text-white">Optional LLM Path (Disabled in Prod):</strong>{' '}
              Amazon Bedrock (`amazon.nova-micro-v1:0`) sits behind `OPSTRACE_ENABLE_BEDROCK=true`
              (OFF by default), input redaction, shared Postgres rate limits (`5/hr` IP, `20/day`
              user, `200/day` global), and the same fail-closed citation + command gates.
            </li>
            <li>
              <strong className="text-white">Browser-Only Verify Mode (`/verify`):</strong>{' '}
              A deterministic verifier that redacts raw logs locally, generates `[L#hash]` tagged
              JSON prompts for any external AI tool, and checks pasted JSON answers offline against
              line existence, unaltered hashes/excerpts, non-negated positive failure signals, shared
              claim/citation terms, and the read-only command allowlist.
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h2 className="font-sans text-sm font-semibold text-white">Verification &amp; Proof</h2>
          </div>
          <p className="font-sans text-xs leading-relaxed text-[#a1a1aa]">
            All automated checks run offline against deterministic gates: {TOTAL_VITEST_TESTS}/
            {TOTAL_VITEST_TESTS} Vitest tests across {TOTAL_VITEST_SUITES} suites
            ({BENCHMARK_METRICS.vitestPassed}/{BENCHMARK_METRICS.vitestTotal} core tests across{' '}
            {BENCHMARK_METRICS.vitestSuites} <code>src/</code> suites plus the{' '}
            <code>tests/verifyAnswer.test.ts</code> suite; includes 500 fuzzed fabricated model
            payloads, <code>fast-check</code> read-only command properties, and 10 unfamiliar public
            log snippets), plus {BENCHMARK_METRICS.goldenEvalScenarios}/
            {BENCHMARK_METRICS.goldenEvalScenarios} golden evals and end-to-end Playwright + axe checks.
          </p>
          <div>
            <Link
              href="/benchmark"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-black px-3.5 py-1.5 font-sans text-xs font-medium text-white transition-colors hover:border-white/[0.3]"
            >
              <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Open Full Benchmark Scorecard &amp; Methodology</span>
            </Link>
          </div>
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-amber-300" />
            <h2 className="font-sans text-sm font-semibold text-white">Real Cost Breakdown</h2>
          </div>
          <div className="overflow-x-auto rounded-xl border border-white/[0.06] bg-black">
            <table className="w-full border-collapse text-left font-sans text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-[11px] text-[#a1a1aa]">
                  <th className="px-3.5 py-2 font-medium">Component</th>
                  <th className="px-3.5 py-2 font-medium">Live Guest Path</th>
                  <th className="px-3.5 py-2 font-medium">AWS / Billing Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-[#d4d4d8]">
                <tr>
                  <td className="px-3.5 py-2 font-medium text-white">Hosting &amp; Postgres RLS</td>
                  <td className="px-3.5 py-2">60s Local Demo (`$0`)</td>
                  <td className="px-3.5 py-2">Amplify Gen 3 Basic tier (free tier within limits)</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2 font-medium text-white">Rule + Citation Engine</td>
                  <td className="px-3.5 py-2">Deterministic in-process (`$0`)</td>
                  <td className="px-3.5 py-2">No external LLM token cost in local mode</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2 font-medium text-white">Amazon Bedrock (Optional)</td>
                  <td className="px-3.5 py-2">Off in guest/production</td>
                  <td className="px-3.5 py-2">Billed separately per token when authorized &amp; enabled</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-400" />
            <h2 className="font-sans text-sm font-semibold text-white">Honest Known Limits</h2>
          </div>
          <ul className="space-y-2 font-sans text-xs leading-relaxed text-[#d4d4d8] list-disc pl-5">
            <li>
              <strong className="text-white">Verified citation ≠ causal proof:</strong> Valid `line_id`
              and `snippetHash` values prove log provenance only; human verification (`verify manually`)
              is still required before running mutating fixes.
            </li>
            <li>
              <strong className="text-white">Bedrock not yet benchmarked:</strong> Account-level
              Bedrock authorization (`NOT_AUTHORIZED`) remains pending, so Bedrock stays OFF in
              production and unbenchmarked. (`infra/bedrock-invocation-alarm.json` is an un-deployed
              template.)
            </li>
            <li>
              <strong className="text-white">Offline rule coverage:</strong> Rule/verdict code frozen
              at <code>8704d0e</code>; later commits removed unused provider plumbing only. Unfamiliar
              logs outside `DECLARATIVE_SIGNATURE_PACK` fail closed (`insufficient_evidence` or
              `no_failure_signature_found` — <em>not evidence that the system is healthy</em>);
              frozen Held-Out v2 (`df90898`, <code>2/8</code> exact match, <code>0/4</code> wrong
              confident, <code>1/6</code> false reassurance on <code>hv2-02</code>) is archived in{' '}
              <code>docs/evidence/heldout-v2-raw-output-df90898.txt</code>.
            </li>
            <li>
              <strong className="text-white">Development model history:</strong> During development,
              Google Gemini (gemini-3.5-flash-lite) was called on the 9 synthetic benchmark cases and
              a connectivity prompt; zero user data or production logs were sent, the integration was
              removed, and live production has no external model configured.
            </li>
            <li>
              <strong className="text-white">IAM scoping for production hardening:</strong> The default
              CLI-created build/execution role (`PowerUserAccess`) would be scoped down to least
              privilege via `aws amplifygen3 env edit --role-arn`.
            </li>
            <li>
              <strong className="text-white">Security header roadmap:</strong> Nonce-based CSP is a
              planned hardening step.
            </li>
            <li>
              <strong className="text-white">Data storage, webhooks &amp; deletion controls:</strong> Signed-in
              sessions store uploaded file names/contents, cited excerpts, and diagnosis text
              (summaries, messages, and trace steps) in PostgreSQL with no automatic expiry;
              deleting a document removes only the file row and does not remove past diagnoses—use{' '}
              <em>Delete session</em> or <em>Delete workspace</em> in the sidebar (
              <code>ON DELETE CASCADE</code>) to remove stored excerpts. Outbound{' '}
              <code>POST /api/dispatch</code> webhooks are user-initiated only, require verified
              authentication, and are SSRF-guarded to public <code>https://</code> endpoints. In
              guest mode, <code>LocalMockBackendAdapter</code> persists workspaces, documents,
              sessions, and a local user stub only in browser <code>window.localStorage</code> (
              <code>opstrace:local:user</code>, <code>opstrace:local:workspaces</code>,{' '}
              <code>opstrace:local:documents</code>, <code>opstrace:local:sessions</code>), while
              sending log payloads over HTTPS to <code>POST /api/analyze</code> for evaluation
              without saving to PostgreSQL (a <em>Clear local data</em> button is proposed to purge{' '}
              <code>opstrace:local:*</code> keys).
            </li>
            <li>
              <strong className="text-white">Verify Mode (`/verify`) network &amp; storage behavior:</strong>{' '}
              Verified by our Playwright zero-network test (<code>e2e/verify-mode.spec.ts</code>):
              loading logs, running best-effort client-side regex redaction, generating `[L#hash]`
              prompts, and verifying pasted AI JSON responses send <strong>zero network requests</strong>{' '}
              and write <strong>nothing</strong> to PostgreSQL or <code>window.localStorage</code>.
              Passing the gate proves structural citation checks only — surviving claims can still be
              wrong (`survived != correct`).
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
