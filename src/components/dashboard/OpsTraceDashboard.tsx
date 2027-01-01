'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthGateModal } from '@/components/auth/AuthGateModal';
import { EscalationQueuePanel } from '@/components/incident/EscalationQueuePanel';
import { IncidentChat, RecheckDeltaSummary } from '@/components/incident/IncidentChat';
import { ReasoningTrace } from '@/components/incident/ReasoningTrace';
import { StoryFlow, StoryStepId } from '@/components/incident/StoryFlow';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';
import { DashboardErrorBoundary } from '@/components/ui/ErrorBoundary';
import {
  AUTH_DEFAULT_QUERY,
  AUTH_TIMEOUT_DOCUMENTS,
  AUTH_TIMEOUT_WORKSPACE,
  AUTH_WORKSPACE_ID,
  DEMO_DOCUMENTS,
  DEMO_SCENARIOS,
  DEMO_WORKSPACE,
  DEMO_WORKSPACE_ID,
  DemoScenarioId,
} from '@/data/demoIncident';
import { CustomLogSample } from '@/data/sampleLogs';
import { getClientAuthHeaders } from '@/lib/amplify/client';
import {
  BackendWakingError,
  COLD_START_RETRY_LIMIT,
  COLD_START_WAKING_MESSAGE,
  isBackendWakingError,
  retryWhileWaking,
} from '@/lib/amplify/keepAlive';
import { getBackendService } from '@/lib/backend';
import {
  inferDocumentCategory,
  parseFileExtension,
  summarizeDocument,
} from '@/lib/engine/parser';
import { CitationAuditProofResult, runCitationAuditProof } from '@/lib/engine/validator';
import { downloadPostMortemMarkdown } from '@/lib/exportPostMortem';
import {
  aggregateRunbookGaps,
  buildEscalationItemFromSession,
  loadEscalationQueue,
  saveEscalationQueue,
  shouldAutoEscalateSession,
  updateEscalationReview,
  upsertEscalationItem,
} from '@/lib/incident/escalationQueue';
import { enforceGroundedOutput } from '@/lib/incident/guardrail';
import { MAX_PASTED_LOG_BYTES, MAX_UPLOADED_DOC_BYTES } from '@/lib/security/limits';
import {
  buildDependencyChain,
  ControlVerificationResult,
  findEpisodicRecall,
  runControlVerification,
} from '@/lib/incident/verification';
import { createId } from '@/lib/utils';
import {
  AnalyzeIncidentResponse,
  AuthUser,
  CitationExcerpt,
  CoeSectionOverrides,
  ConfidenceBreakdown,
  EnvironmentTier,
  EscalationQueueItem,
  EscalationReviewStatus,
  ExecutionMode,
  IncidentMessage,
  IncidentSession,
  IncidentStatus,
  KnowledgeDocument,
  RefutedHypothesis,
  RuntimeHealth,
  TraceStep,
  Workspace,
} from '@/types/opstrace';

function OpsTraceDashboardInner() {
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [mode, setMode] = useState<ExecutionMode>('local');
  const [health, setHealth] = useState<RuntimeHealth | null>(null);
  const [awsBackendState, setAwsBackendState] = useState<'ready' | 'waking' | 'unknown'>('unknown');
  const [awsWakeState, setAwsWakeState] = useState<{
    status: 'idle' | 'waking' | 'error';
    attempt: number;
    maxAttempts: number;
    message: string;
  }>({
    status: 'idle',
    attempt: 0,
    maxAttempts: COLD_START_RETRY_LIMIT,
    message: '',
  });
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [selectedScenarioId, setSelectedScenarioId] = useState<DemoScenarioId>('checkout-502');
  const pendingScenarioRef = useRef<DemoScenarioId | null>(null);
  const [storyStep, setStoryStep] = useState<StoryStepId | null>('alert');
  const [isStoryRunning, setIsStoryRunning] = useState(false);
  const [storyError, setStoryError] = useState<string | null>(null);
  const [storyStep2Result, setStoryStep2Result] = useState<AnalyzeIncidentResponse | null>(null);
  const [storyStep4Result, setStoryStep4Result] = useState<AnalyzeIncidentResponse | null>(null);
  const [storyCombinedDocs, setStoryCombinedDocs] = useState<KnowledgeDocument[]>(
    AUTH_TIMEOUT_DOCUMENTS
  );
  const [storyEvidenceKind, setStoryEvidenceKind] = useState<
    'simulated-dns' | 'simulated-noisy' | 'custom-paste' | null
  >(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isTraceOpen, setIsTraceOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([DEMO_WORKSPACE]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(DEMO_WORKSPACE_ID);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>(DEMO_DOCUMENTS);
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(
    DEMO_DOCUMENTS[0]?.id ?? null
  );
  const [inspectedDocId, setInspectedDocId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<IncidentSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const [liveSteps, setLiveSteps] = useState<TraceStep[]>([]);
  const [liveLatencyMs, setLiveLatencyMs] = useState<number>(0);
  const [liveElapsedMs, setLiveElapsedMs] = useState<number>(0);
  const [liveConfidence, setLiveConfidence] = useState<number>(0);
  const [liveBreakdown, setLiveBreakdown] = useState<ConfidenceBreakdown | undefined>(undefined);
  const [liveRefuted, setLiveRefuted] = useState<RefutedHypothesis[] | undefined>(undefined);
  const [liveMissing, setLiveMissing] = useState<string[] | undefined>(undefined);
  const [engineUsed, setEngineUsed] = useState<string>('local-engine');
  const [sessionEngines, setSessionEngines] = useState<
    Record<string, { engineUsed: string; fallbackReason?: string }>
  >({});
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [isHydratingWorkspace, setIsHydratingWorkspace] = useState<boolean>(false);
  const [auditProofResult, setAuditProofResult] = useState<CitationAuditProofResult | null>(null);
  const [recheckOutcome, setRecheckOutcome] = useState<'stayed_refused' | 'upgraded' | null>(null);
  const [recheckDelta, setRecheckDelta] = useState<RecheckDeltaSummary | null>(null);
  const [controlVerifications, setControlVerifications] = useState<
    Record<string, ControlVerificationResult>
  >({});

  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [selectedCitationId, setSelectedCitationId] = useState<string | null>(null);
  const [citationFocusSeq, setCitationFocusSeq] = useState<number>(0);
  const [docPreviewCitations, setDocPreviewCitations] = useState<CitationExcerpt[]>([]);
  const [escalationQueue, setEscalationQueue] = useState<EscalationQueueItem[]>([]);
  const [isEscalationQueueOpen, setIsEscalationQueueOpen] = useState<boolean>(false);
  const [coeOverridesBySession, setCoeOverridesBySession] = useState<
    Record<string, CoeSectionOverrides>
  >({});

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) {
        setEscalationQueue(loadEscalationQueue());
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const runbookGaps = useMemo(
    () => aggregateRunbookGaps(escalationQueue),
    [escalationQueue]
  );

  const pendingEscalationsCount = useMemo(
    () => escalationQueue.filter((item) => item.reviewStatus === 'needs_review').length,
    [escalationQueue]
  );

  function handleUpdateEscalationReview(
    itemId: string,
    patch: {
      reviewStatus: EscalationReviewStatus;
      reviewerNote?: string;
      runbookGapTopic?: string;
    }
  ) {
    setEscalationQueue((prev) => {
      const next = updateEscalationReview(prev, itemId, patch);
      saveEscalationQueue(next);
      return next;
    });
  }

  const backend = useMemo(
    () => getBackendService(mode, health?.backendProvider),
    [mode, health?.backendProvider]
  );

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null,
    [workspaces, activeWorkspaceId]
  );

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  const activeMessages: IncidentMessage[] = useMemo(
    () => activeSession?.messages ?? [],
    [activeSession]
  );

  const displayedSteps: TraceStep[] = useMemo(() => {
    if (liveSteps.length > 0) return liveSteps;
    return activeSession?.traceSteps ?? [];
  }, [liveSteps, activeSession]);

  const allCitations: CitationExcerpt[] = useMemo(() => {
    const map = new Map<string, CitationExcerpt>();
    for (const msg of activeMessages) {
      for (const c of msg.citations) map.set(c.id, c);
    }
    for (const step of displayedSteps) {
      for (const c of step.citations) map.set(c.id, c);
    }
    for (const c of docPreviewCitations) {
      map.set(c.id, c);
    }
    return Array.from(map.values());
  }, [displayedSteps, activeMessages, docPreviewCitations]);

  const activeFollowupPrompts = useMemo(() => {
    if (activeWorkspaceId === AUTH_WORKSPACE_ID) {
      return DEMO_SCENARIOS['auth-timeout-ambiguous'].followupPrompts;
    }
    return DEMO_SCENARIOS[selectedScenarioId].followupPrompts;
  }, [activeWorkspaceId, selectedScenarioId]);

  const activeDependencyChain = useMemo(() => {
    if (!activeSession || isAnalyzing) return [];
    return buildDependencyChain(activeSession, allCitations);
  }, [activeSession, allCitations, isAnalyzing]);

  const activeEpisodicRecall = useMemo(() => {
    if (!activeSession || isAnalyzing) return [];
    return findEpisodicRecall(activeSession, documents);
  }, [activeSession, documents, isAnalyzing]);

  const activeControlVerification = activeSession
    ? (controlVerifications[activeSession.id] ?? null)
    : null;

  useEffect(() => {
    if (!isAnalyzing) return;
    const started = performance.now();
    const interval = window.setInterval(() => {
      setLiveElapsedMs(Math.round(performance.now() - started));
    }, 50);
    return () => window.clearInterval(interval);
  }, [isAnalyzing]);

  const hydrateWorkspaceData = useCallback(
    async (
      targetMode: ExecutionMode,
      preferredWorkspaceId?: string,
      preserveWelcome = false,
      providerHint?: RuntimeHealth['backendProvider']
    ) => {
      const svc = getBackendService(targetMode, providerHint);

      if (targetMode === 'aws') {
        setIsHydratingWorkspace(true);
        setWorkspaces([]);
        setActiveWorkspaceId('');
        setDocuments([]);
        setSessions([]);
        setActiveSessionId(null);
      }

      try {
        const loadWorkspacePayload = async () => {
          const currentUser = await svc.getCurrentUser();
          setUser(currentUser);

          if (targetMode === 'aws' && !currentUser) {
            setAuthModalOpen(true);
            return { needsAuth: true as const, hasSessions: false };
          }

          let loadedWorkspaces = await svc.listWorkspaces();
          if (targetMode === 'aws' && loadedWorkspaces.length === 0 && currentUser) {
            const seededWs = await svc.createWorkspace({
              name: DEMO_WORKSPACE.name,
              description: DEMO_WORKSPACE.description,
              environment: DEMO_WORKSPACE.environment,
            });
            await Promise.all(
              DEMO_DOCUMENTS.map((doc) =>
                svc.uploadDocument({
                  workspaceId: seededWs.id,
                  title: doc.title,
                  fileName: doc.fileName,
                  fileType: doc.fileType,
                  category: doc.category,
                  content: doc.content,
                  summary: doc.summary,
                })
              )
            );
            loadedWorkspaces = [seededWs];
          }

          const nextWorkspaces =
            loadedWorkspaces.length > 0
              ? loadedWorkspaces
              : targetMode === 'local'
                ? [DEMO_WORKSPACE]
                : [];
          setWorkspaces(nextWorkspaces);

          const selectedWsId =
            preferredWorkspaceId && nextWorkspaces.some((w) => w.id === preferredWorkspaceId)
              ? preferredWorkspaceId
              : (nextWorkspaces[0]?.id ?? '');

          setActiveWorkspaceId(selectedWsId);

          if (selectedWsId) {
            const [docs, sess] = await Promise.all([
              svc.listDocuments(selectedWsId),
              svc.listSessions(selectedWsId),
            ]);
            setDocuments(docs);
            setSelectedDocumentId(docs[0]?.id ?? null);
            setInspectedDocId(null);
            setSessions(sess);
            setActiveSessionId(preserveWelcome ? null : (sess[0]?.id ?? null));
            setIsTraceOpen(false);
            setLiveSteps([]);
            return { needsAuth: false as const, hasSessions: sess.length > 0 };
          } else {
            setDocuments([]);
            setSelectedDocumentId(null);
            setSessions([]);
            setActiveSessionId(null);
            setIsTraceOpen(false);
            return { needsAuth: false as const, hasSessions: false };
          }
        };

        const outcome =
          targetMode === 'aws'
            ? await retryWhileWaking(
                async (attempt) => {
                  if (attempt > 1) {
                    setAwsBackendState('waking');
                    setAwsWakeState({
                      status: 'waking',
                      attempt,
                      maxAttempts: COLD_START_RETRY_LIMIT,
                      message: COLD_START_WAKING_MESSAGE,
                    });
                  }
                  try {
                    return await loadWorkspacePayload();
                  } catch (err) {
                    if (isBackendWakingError(err)) {
                      setAwsBackendState('waking');
                      setAwsWakeState({
                        status: 'waking',
                        attempt,
                        maxAttempts: COLD_START_RETRY_LIMIT,
                        message: COLD_START_WAKING_MESSAGE,
                      });
                    }
                    throw err;
                  }
                },
                { maxAttempts: COLD_START_RETRY_LIMIT, delayMs: 2500 }
              )
            : await loadWorkspacePayload();

        if (targetMode === 'aws') {
          setAwsBackendState('ready');
          setAwsWakeState({
            status: 'idle',
            attempt: 0,
            maxAttempts: COLD_START_RETRY_LIMIT,
            message: '',
          });
        }
        return outcome.hasSessions;
      } catch (err) {
        if (targetMode === 'aws') {
          // Never silently fall back to localStorage when AWS mode is waking or failing.
          const isWaking = isBackendWakingError(err);
          setAwsBackendState(isWaking ? 'waking' : 'unknown');
          setAwsWakeState({
            status: 'error',
            attempt: COLD_START_RETRY_LIMIT,
            maxAttempts: COLD_START_RETRY_LIMIT,
            message:
              err instanceof Error
                ? err.message
                : 'Unable to reach the AWS database. Click Retry to try again.',
          });
          return false;
        }
        throw err;
      } finally {
        if (targetMode === 'aws') {
          setIsHydratingWorkspace(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      let detectedMode: ExecutionMode = 'local';
      let detectedProvider: RuntimeHealth['backendProvider'] = 'local';
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as RuntimeHealth;
          if (!cancelled) {
            setHealth(data);
            if (data.backendStatus === 'waking' || data.backendStatus === 'ready') {
              setAwsBackendState(data.backendStatus);
            }
            detectedProvider = data.backendProvider;
            if (data.recommendedMode === 'aws') {
              try {
                const existingAwsUser = await getBackendService(
                  'aws',
                  data.backendProvider
                ).getCurrentUser();
                detectedMode = existingAwsUser ? 'aws' : 'local';
              } catch (err) {
                // If an active AWS session hits a waking backend, stay in AWS mode and retry cleanly.
                detectedMode = isBackendWakingError(err) ? 'aws' : 'local';
              }
            } else {
              detectedMode = 'local';
            }
          }
        }
      } catch {
        // Initial health check error only defaults when not already committed to AWS mode
      }

      if (!cancelled) {
        const params =
          typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const rawScenario = params?.get('scenario');
        const scenarioParam: DemoScenarioId | null =
          rawScenario === 'auth-timeout-ambiguous' || rawScenario === 'checkout-502'
            ? rawScenario
            : null;
        const initialWorkspaceId =
          scenarioParam === 'auth-timeout-ambiguous' ? AUTH_WORKSPACE_ID : DEMO_WORKSPACE_ID;

        setMode(detectedMode);
        const hasPersistedAwsSessions = await hydrateWorkspaceData(
          detectedMode,
          detectedMode === 'aws' ? undefined : initialWorkspaceId,
          detectedMode !== 'aws',
          detectedProvider
        );

        if (scenarioParam) {
          setSelectedScenarioId(scenarioParam);
          pendingScenarioRef.current = scenarioParam;
          setStoryStep(null);
          setIsSidebarOpen(typeof window !== 'undefined' && window.innerWidth >= 1280);
        } else if (detectedMode === 'aws' && hasPersistedAwsSessions) {
          setStoryStep(null);
          setIsSidebarOpen(typeof window !== 'undefined' && window.innerWidth >= 768);
        } else {
          setStoryStep('alert');
          setIsSidebarOpen(false);
        }

        if (!cancelled) setIsBootstrapping(false);
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [hydrateWorkspaceData]);

  useEffect(() => {
    if (isBootstrapping || !pendingScenarioRef.current || isAnalyzing) return;
    const target = pendingScenarioRef.current;
    pendingScenarioRef.current = null;
    void handleRunDemoIncident(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBootstrapping]);

  async function connectAwsWithRetries(): Promise<boolean> {
    if (!health?.amplifyConfigured && !health?.gen3Configured) {
      setAuthModalOpen(true);
      return false;
    }

    setMode('aws');
    setAwsWakeState({
      status: 'waking',
      attempt: 1,
      maxAttempts: COLD_START_RETRY_LIMIT,
      message: COLD_START_WAKING_MESSAGE,
    });

    try {
      const existingUser = await retryWhileWaking(
        async (attempt) => {
          setAwsBackendState('waking');
          setAwsWakeState({
            status: 'waking',
            attempt,
            maxAttempts: COLD_START_RETRY_LIMIT,
            message: COLD_START_WAKING_MESSAGE,
          });
          const probeRes = await fetch('/api/health?probe=1', { cache: 'no-store' });
          if (!probeRes.ok) {
            throw new BackendWakingError(`${COLD_START_WAKING_MESSAGE} (HTTP ${probeRes.status}).`);
          }
          const probeData = (await probeRes.json()) as RuntimeHealth;
          setHealth(probeData);
          if (probeData.backendStatus === 'waking') {
            throw new BackendWakingError(COLD_START_WAKING_MESSAGE);
          }
          setAwsBackendState('ready');
          return getBackendService('aws', probeData.backendProvider).getCurrentUser();
        },
        { maxAttempts: COLD_START_RETRY_LIMIT, delayMs: 2500 }
      );

      setAwsWakeState({
        status: 'idle',
        attempt: 0,
        maxAttempts: COLD_START_RETRY_LIMIT,
        message: '',
      });
      if (!existingUser) {
        setAuthModalOpen(true);
        return false;
      }
      await hydrateWorkspaceData('aws', undefined, false, health?.backendProvider);
      return true;
    } catch (err) {
      setAwsBackendState('waking');
      setAwsWakeState({
        status: 'error',
        attempt: COLD_START_RETRY_LIMIT,
        maxAttempts: COLD_START_RETRY_LIMIT,
        message:
          err instanceof Error
            ? err.message
            : 'AWS database did not wake up in time. Click Retry to try again.',
      });
      return false;
    }
  }

  async function handleToggleMode(nextMode: ExecutionMode) {
    if (nextMode === mode && awsWakeState.status !== 'error') return;
    if (nextMode === 'aws') {
      await connectAwsWithRetries();
      return;
    }
    setAwsWakeState({
      status: 'idle',
      attempt: 0,
      maxAttempts: COLD_START_RETRY_LIMIT,
      message: '',
    });
    setMode(nextMode);
    await hydrateWorkspaceData(
      nextMode,
      undefined,
      nextMode === 'local',
      health?.backendProvider
    );
  }

  async function loadWorkspaceContents(workspaceId: string) {
    setActiveWorkspaceId(workspaceId);
    if (workspaceId === AUTH_WORKSPACE_ID) {
      setSelectedScenarioId('auth-timeout-ambiguous');
    } else if (workspaceId === DEMO_WORKSPACE_ID) {
      setSelectedScenarioId('checkout-502');
    }
    setDocuments([]);
    setSelectedDocumentId(null);
    setInspectedDocId(null);
    setSessions([]);
    setActiveSessionId(null);
    setIsTraceOpen(false);
    setLiveSteps([]);
    setLiveBreakdown(undefined);
    setLiveRefuted(undefined);
    setLiveMissing(undefined);
    setAuditProofResult(null);
    setRecheckOutcome(null);
    setRecheckDelta(null);
    setDocPreviewCitations([]);
    const [docs, sess] = await Promise.all([
      backend.listDocuments(workspaceId),
      backend.listSessions(workspaceId),
    ]);
    setDocuments(docs);
    setSelectedDocumentId(docs[0]?.id ?? null);
    setInspectedDocId(null);
    setSessions(sess);
    setActiveSessionId(sess[0]?.id ?? null);
  }

  async function handleSelectWorkspace(workspaceId: string) {
    if (isHydratingWorkspace) return;
    setIsHydratingWorkspace(true);
    try {
      await loadWorkspaceContents(workspaceId);
    } finally {
      setIsHydratingWorkspace(false);
    }
  }

  async function handleCreateWorkspace(name: string, env: EnvironmentTier) {
    if (isHydratingWorkspace) return;
    setIsHydratingWorkspace(true);
    try {
      const created = await backend.createWorkspace({ name, environment: env });
      await loadWorkspaceContents(created.id);
      setWorkspaces((prev) => [...prev, created]);
    } finally {
      setIsHydratingWorkspace(false);
    }
  }

  async function handleDeleteWorkspace(workspaceId: string) {
    if (isHydratingWorkspace) return;
    await backend.deleteWorkspace(workspaceId);
    const remaining = workspaces.filter((w) => w.id !== workspaceId);
    setWorkspaces(remaining);

    if (workspaceId === activeWorkspaceId) {
      if (remaining[0]) {
        await handleSelectWorkspace(remaining[0].id);
      } else {
        setActiveWorkspaceId('');
        setDocuments([]);
        setSessions([]);
        setActiveSessionId(null);
        setInspectedDocId(null);
        setIsTraceOpen(false);
        setLiveSteps([]);
        setLiveBreakdown(undefined);
        setLiveRefuted(undefined);
        setLiveMissing(undefined);
        setAuditProofResult(null);
        setRecheckOutcome(null);
        setRecheckDelta(null);
      }
    }
  }

  async function handleDeleteSession(sessionId: string) {
    if (!activeWorkspaceId) return;
    await backend.deleteSession(activeWorkspaceId, sessionId);
    const remaining = sessions.filter((s) => s.id !== sessionId);
    setSessions(remaining);

    if (sessionId === activeSessionId) {
      setActiveSessionId(remaining[0]?.id ?? null);
      setInspectedDocId(null);
      setIsTraceOpen(false);
      setLiveSteps([]);
      setLiveBreakdown(undefined);
      setLiveRefuted(undefined);
      setLiveMissing(undefined);
      setAuditProofResult(null);
      setRecheckOutcome(null);
      setRecheckDelta(null);
    }
  }

  async function handleUploadFiles(fileList: FileList) {
    if (isHydratingWorkspace || !activeWorkspaceId) return;
    const files = Array.from(fileList);
    const uploadedDocs: KnowledgeDocument[] = [];

    for (const file of files) {
      const ext = parseFileExtension(file.name);
      if (!ext) {
        throw new Error(`Unsupported file "${file.name}". Allowed: .md, .txt, .json, .log`);
      }
      if (file.size > MAX_UPLOADED_DOC_BYTES) {
        throw new Error(
          `File "${file.name}" exceeds the ${Math.round(MAX_UPLOADED_DOC_BYTES / 1024)} KB per-artifact limit.`
        );
      }
      const content = await file.text();
      if (new Blob([content]).size > MAX_UPLOADED_DOC_BYTES) {
        throw new Error(
          `File "${file.name}" exceeds the ${Math.round(MAX_UPLOADED_DOC_BYTES / 1024)} KB per-artifact limit.`
        );
      }
      const category = inferDocumentCategory(file.name, ext, content);
      const summary = summarizeDocument(file.name, category, content);

      const saved = await backend.uploadDocument({
        workspaceId: activeWorkspaceId,
        title: file.name.replace(/\.[^.]+$/, ''),
        fileName: file.name,
        fileType: ext,
        category,
        content,
        summary,
      });
      uploadedDocs.push(saved);
    }

    setDocuments((prev) => [...uploadedDocs, ...prev]);
    if (uploadedDocs[0]) {
      setSelectedDocumentId(uploadedDocs[0].id);
    }
  }

  async function handleDeleteDocument(documentId: string) {
    if (!activeWorkspaceId) return;
    await backend.deleteDocument(activeWorkspaceId, documentId);
    setDocuments((prev) => prev.filter((d) => d.id !== documentId));
    setSelectedDocumentId((curr) => (curr === documentId ? null : curr));
  }

  function handleInspectDocument(doc: KnowledgeDocument) {
    setSelectedDocumentId(doc.id);
    if (activeMessages.length === 0) {
      setInspectedDocId(doc.id);
      return;
    }

    const lines = doc.content.split(/\r?\n/);
    const previewCit: CitationExcerpt = {
      id: `preview_${doc.id}`,
      documentId: doc.id,
      documentTitle: doc.title,
      fileName: doc.fileName,
      category: doc.category,
      startLine: 1,
      endLine: Math.min(lines.length, 40),
      excerpt: lines.slice(0, 40).join('\n'),
      relevanceScore: 1,
      reason: `Direct file inspection (${doc.lineCount} total lines)`,
    };
    setDocPreviewCitations([previewCit]);
    setSelectedCitationId(previewCit.id);
    setCitationFocusSeq((n) => n + 1);
    setIsDrawerOpen(true);
  }

  function handleOpenCitation(citationId: string) {
    setSelectedCitationId(citationId);
    setCitationFocusSeq((n) => n + 1);
    setIsDrawerOpen(true);
  }

  async function runIncidentAnalysis(
    query: string,
    targetDocs: KnowledgeDocument[],
    targetWorkspace: Workspace,
    forceFreshSession = false,
    reuseSession?: IncidentSession | null,
    options?: {
      isEvidenceRecheck?: boolean;
      addedArtifactName?: string;
      prevVerdict?: IncidentSession['verdict'];
      prevConfidence?: number;
      prevCitationKeys?: string[];
    }
  ) {
    setIsAnalyzing(true);
    setEngineUsed('local-engine');
    setInspectedDocId(null);
    setLiveElapsedMs(0);
    setLiveBreakdown(undefined);
    setLiveRefuted(undefined);
    setLiveMissing(undefined);
    setAuditProofResult(null);
    if (!options?.isEvidenceRecheck) {
      setRecheckOutcome(null);
      setRecheckDelta(null);
    }
    setDocPreviewCitations([]);

    const currentActive = reuseSession ? null : forceFreshSession ? null : activeSession;
    const sessionId = reuseSession?.id ?? currentActive?.id ?? createId('sess');
    const userMsg: IncidentMessage = {
      id: createId('msg'),
      role: 'user',
      content: query,
      timestamp: new Date().toISOString(),
      citations: [],
      sessionId,
    };

    const existingMessages = currentActive ? currentActive.messages : [];
    const nextMessagesWithUser = [...existingMessages, userMsg];

    const optimisticSession: IncidentSession = currentActive
      ? {
          ...currentActive,
          messages: nextMessagesWithUser,
          updatedAt: userMsg.timestamp,
        }
      : {
          id: sessionId,
          workspaceId: targetWorkspace.id,
          title: reuseSession?.title ?? 'Investigating Incident...',
          severity: reuseSession?.severity ?? 'sev1',
          status: reuseSession?.status ?? 'investigating',
          verdict: reuseSession?.verdict ?? 'insufficient_evidence',
          query,
          summary: '',
          totalLatencyMs: 0,
          overallConfidence: 0,
          traceSteps: [],
          messages: nextMessagesWithUser,
          createdAt: reuseSession?.createdAt ?? userMsg.timestamp,
          updatedAt: userMsg.timestamp,
        };

    setSessions((prev) => {
      const exists = prev.some((s) => s.id === sessionId);
      return exists
        ? prev.map((s) => (s.id === sessionId ? optimisticSession : s))
        : [optimisticSession, ...prev];
    });
    setActiveSessionId(sessionId);

    setLiveSteps([]);
    setLiveConfidence(0);

    try {
      const authHeaders = await getClientAuthHeaders();
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          workspaceId: targetWorkspace.id,
          workspaceName: targetWorkspace.name,
          query,
          documents: targetDocs.map((d) => ({
            id: d.id,
            title: d.title,
            fileName: d.fileName,
            fileType: d.fileType,
            category: d.category,
            content: d.content,
          })),
          history: existingMessages.map((m) => ({ role: m.role, content: m.content })),
          preferLocalEngine: mode === 'local' && !health?.llmConfigured,
          useLiveCloudWatch: mode === 'aws' && health?.ingestionMode === 'LIVE',
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `Analysis endpoint failed (HTTP ${response.status})`);
      }

      const rawResult = (await response.json()) as AnalyzeIncidentResponse;
      const gated = enforceGroundedOutput(
        rawResult,
        targetDocs.map((d) => ({
          id: d.id,
          title: d.title,
          fileName: d.fileName,
          fileType: d.fileType,
          category: d.category,
          content: d.content,
        }))
      );
      const result = gated.safeResponse;
      const finalizedSteps: TraceStep[] = result.traceSteps.map((s) => ({
        ...s,
        id: createId('step'),
        sessionId,
      }));

      setLiveSteps(finalizedSteps);
      setLiveLatencyMs(result.totalLatencyMs);
      setLiveConfidence(result.overallConfidence);
      setLiveBreakdown(result.confidenceBreakdown);
      setLiveRefuted(result.refutedHypotheses);
      setLiveMissing(result.missingEvidence);
      setEngineUsed(result.engineUsed);
      setSessionEngines((prev) => ({
        ...prev,
        [sessionId]: {
          engineUsed: result.engineUsed,
          fallbackReason: result.fallbackReason,
        },
      }));

      const assistantMsg: IncidentMessage = {
        id: createId('msg'),
        role: 'assistant',
        content: result.answer,
        timestamp: new Date().toISOString(),
        citations: result.citations,
        sessionId,
      };

      const completedSession: IncidentSession = {
        ...optimisticSession,
        title: currentActive ? currentActive.title : result.sessionTitle,
        severity: result.severity,
        verdict: result.verdict,
        summary: result.summary,
        totalLatencyMs: result.totalLatencyMs,
        overallConfidence: result.overallConfidence,
        confidenceBreakdown: result.confidenceBreakdown,
        refutedHypotheses: result.refutedHypotheses,
        missingEvidence: result.missingEvidence,
        rejectedCitations: result.rejectedCitations,
        traceSteps: finalizedSteps,
        messages: [...nextMessagesWithUser, assistantMsg],
        updatedAt: assistantMsg.timestamp,
      };

      const persisted = await backend.saveSession(completedSession);
      setSessions((prev) =>
        prev.some((s) => s.id === sessionId)
          ? prev.map((s) => (s.id === sessionId ? persisted : s))
          : [persisted, ...prev]
      );
      setActiveSessionId(persisted.id);

      if (shouldAutoEscalateSession(persisted)) {
        const escalationItem = buildEscalationItemFromSession(persisted);
        setEscalationQueue((prev) => {
          const next = upsertEscalationItem(prev, escalationItem);
          saveEscalationQueue(next);
          return next;
        });
      }

      if (options?.isEvidenceRecheck) {
        const nextControl = runControlVerification(persisted);
        setControlVerifications((prev) => ({ ...prev, [persisted.id]: nextControl }));
        const outcome = result.verdict === 'grounded' ? 'upgraded' : 'stayed_refused';
        setRecheckOutcome(outcome);

        const prevKeys = new Set(options.prevCitationKeys ?? []);
        const newCitations = result.citations.filter(
          (c) => !prevKeys.has(`${c.documentId}:${c.startLine}:${c.endLine}`)
        );
        const artifactLabel = options.addedArtifactName ?? 'followup-evidence.log';
        setRecheckDelta({
          outcome,
          previousVerdict: options.prevVerdict ?? 'insufficient_evidence',
          nextVerdict: result.verdict,
          previousConfidence: options.prevConfidence ?? 0,
          nextConfidence: result.overallConfidence,
          addedArtifactName: artifactLabel,
          newCitationsCount: newCitations.length,
          newCitations,
          explanation:
            outcome === 'upgraded'
              ? 'Follow-up diagnostic output supplied positive causal evidence in'
              : 'New lines were evaluated fail-closed, but causal signals remain missing or negated in',
        });
      }

      if (result.citations.length > 0) {
        setSelectedCitationId(result.citations[0].id);
      }
    } catch (err) {
      setLiveSteps([]);
      const errorMsg: IncidentMessage = {
        id: createId('msg'),
        role: 'assistant',
        content: `Analysis failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
        timestamp: new Date().toISOString(),
        citations: [],
        sessionId,
      };
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId ? { ...s, messages: [...nextMessagesWithUser, errorMsg] } : s
        )
      );
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleRunDemoIncident(scenarioIdArg?: DemoScenarioId) {
    if (isAnalyzing || isHydratingWorkspace) return;
    const scenarioId = scenarioIdArg ?? selectedScenarioId;
    setSelectedScenarioId(scenarioId);
    const scenario = DEMO_SCENARIOS[scenarioId];

    setActiveSessionId(null);
    setLiveSteps([]);

    const candidateWorkspaces =
      mode === 'aws'
        ? workspaces.filter((w) => w.id !== DEMO_WORKSPACE_ID && w.id !== AUTH_WORKSPACE_ID)
        : workspaces;

    let targetWs =
      candidateWorkspaces.find(
        (w) => w.id === scenario.workspace.id || w.slug === scenario.workspace.slug
      ) ?? null;

    if (!targetWs) {
      if (mode === 'aws') {
        targetWs = await backend.createWorkspace({
          name: scenario.workspace.name,
          description: scenario.workspace.description,
          environment: scenario.workspace.environment,
        });
        setWorkspaces((prev) => [
          targetWs!,
          ...prev.filter((w) => w.id !== DEMO_WORKSPACE_ID && w.id !== AUTH_WORKSPACE_ID),
        ]);
      } else {
        targetWs = scenario.workspace;
        setWorkspaces((prev) => [scenario.workspace, ...prev]);
      }
    }

    let targetDocs = documents;
    let workspaceSessions = sessions;
    if (activeWorkspaceId !== targetWs.id || mode === 'aws') {
      setActiveWorkspaceId(targetWs.id);
      const [loaded, loadedSessions] = await Promise.all([
        backend.listDocuments(targetWs.id),
        backend.listSessions(targetWs.id),
      ]);
      if (loaded.length > 0) {
        targetDocs = loaded;
      } else if (mode === 'aws') {
        targetDocs = await Promise.all(
          scenario.documents.map((doc) =>
            backend.uploadDocument({
              workspaceId: targetWs!.id,
              title: doc.title,
              fileName: doc.fileName,
              fileType: doc.fileType,
              category: doc.category,
              content: doc.content,
              summary: doc.summary,
            })
          )
        );
      } else {
        targetDocs = scenario.documents;
      }
      workspaceSessions = loadedSessions;
      setDocuments(targetDocs);
      setSessions(loadedSessions);
      setSelectedDocumentId(targetDocs[0]?.id ?? null);
    } else if (targetDocs.length === 0) {
      targetDocs = scenario.documents;
      setDocuments(scenario.documents);
      setSelectedDocumentId(scenario.documents[0]?.id ?? null);
    }

    const existingScenarioSession =
      workspaceSessions.find(
        (s) => s.workspaceId === targetWs.id && s.query === scenario.defaultQuery
      ) ?? null;

    await runIncidentAnalysis(
      scenario.defaultQuery,
      targetDocs,
      targetWs,
      true,
      existingScenarioSession
    );
  }

  async function handleRunCustomSample(sample: CustomLogSample) {
    if (isAnalyzing) return;

    setActiveSessionId(null);
    setLiveSteps([]);

    const sampleWsName = `sample-${sample.id}`;
    const existingWs = workspaces.find((w) => w.slug === sampleWsName);
    let targetWs: Workspace;
    if (existingWs) {
      targetWs = existingWs;
    } else {
      targetWs = await backend.createWorkspace({
        name: sampleWsName,
        environment: 'staging',
      });
      setWorkspaces((prev) => [...prev, targetWs]);
    }

    setActiveWorkspaceId(targetWs.id);
    const existingDocs = await backend.listDocuments(targetWs.id);
    let targetDoc = existingDocs.find((d) => d.fileName === sample.fileName);

    if (!targetDoc) {
      const summary = summarizeDocument(sample.fileName, sample.category, sample.content);
      targetDoc = await backend.uploadDocument({
        workspaceId: targetWs.id,
        title: sample.label,
        fileName: sample.fileName,
        fileType: sample.fileType,
        category: sample.category,
        content: sample.content,
        summary,
      });
    }

    const nextDocs = existingDocs.some((d) => d.id === targetDoc.id)
      ? existingDocs
      : [targetDoc, ...existingDocs];
    setDocuments(nextDocs);
    setSelectedDocumentId(targetDoc.id);

    await runIncidentAnalysis(sample.query, nextDocs, targetWs, true);
  }

  async function handleSendQuery(query: string, pastedLog?: string) {
    if (!activeWorkspace) return;
    let targetDocs = documents;
    if (pastedLog && pastedLog.trim()) {
      const pastedBytes = new Blob([pastedLog]).size;
      if (pastedBytes > MAX_PASTED_LOG_BYTES) {
        throw new Error(
          `Pasted log is ${Math.ceil(pastedBytes / 1024)} KB, exceeding the ${Math.round(MAX_PASTED_LOG_BYTES / 1024)} KB limit.`
        );
      }
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(11, 19);
      const fileName = `pasted-log-${stamp}.log`;
      const category = inferDocumentCategory(fileName, 'log', pastedLog);
      const summary = summarizeDocument(fileName, category, pastedLog);
      const saved = await backend.uploadDocument({
        workspaceId: activeWorkspace.id,
        title: fileName,
        fileName,
        fileType: 'log',
        category,
        content: pastedLog,
        summary,
      });
      targetDocs = [saved, ...documents];
      setDocuments(targetDocs);
      setSelectedDocumentId(saved.id);
    }
    await runIncidentAnalysis(query, targetDocs, activeWorkspace, false);
  }

  async function handleRecheckEvidence(pastedOutput: string) {
    if (!activeWorkspace || !pastedOutput.trim() || isAnalyzing) return;
    const pastedBytes = new Blob([pastedOutput]).size;
    if (pastedBytes > MAX_PASTED_LOG_BYTES) {
      throw new Error(
        `Follow-up evidence is ${Math.ceil(pastedBytes / 1024)} KB, exceeding the ${Math.round(MAX_PASTED_LOG_BYTES / 1024)} KB limit.`
      );
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(11, 19);
    const fileName = `followup-evidence-${stamp}.log`;
    const category = inferDocumentCategory(fileName, 'log', pastedOutput);
    const summary = summarizeDocument(fileName, category, pastedOutput);
    const saved = await backend.uploadDocument({
      workspaceId: activeWorkspace.id,
      title: `Follow-up Diagnostic Output (${stamp})`,
      fileName,
      fileType: 'log',
      category,
      content: pastedOutput,
      summary,
    });
    const nextDocs = [saved, ...documents];
    setDocuments(nextDocs);
    setSelectedDocumentId(saved.id);

    const prevKeys = allCitations.map((c) => `${c.documentId}:${c.startLine}:${c.endLine}`);
    const prevVerdict = activeSession?.verdict ?? 'insufficient_evidence';
    const prevConfidence = activeSession?.overallConfidence ?? 0;

    await runIncidentAnalysis(
      `Re-evaluate root cause with newly supplied diagnostic output (${fileName}).`,
      nextDocs,
      activeWorkspace,
      false,
      null,
      {
        isEvidenceRecheck: true,
        addedArtifactName: fileName,
        prevVerdict,
        prevConfidence,
        prevCitationKeys: prevKeys,
      }
    );
  }

  async function handleUpdateStatus(status: IncidentStatus) {
    if (!activeSession) return;
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSession.id ? { ...s, status } : s))
    );
    await backend.updateSessionStatus(activeSession.id, status);
  }

  function handleToggleAuditProof() {
    if (auditProofResult) {
      setAuditProofResult(null);
      return;
    }

    const baseSteps = displayedSteps.map(({ id: _id, sessionId: _sid, ...rest }) => {
      void _id;
      void _sid;
      return rest;
    });
    const baseCitations = allCitations.filter((c) => !c.id.startsWith('preview_'));
    const baseVerdict = activeSession?.verdict ?? 'grounded';
    const baseRefuted = liveRefuted ?? activeSession?.refutedHypotheses ?? [];
    const baseMissing = liveMissing ?? activeSession?.missingEvidence ?? [];

    const proof = runCitationAuditProof({
      citations: baseCitations,
      steps: baseSteps,
      documents,
      verdict: baseVerdict,
      refutedHypotheses: baseRefuted,
      missingEvidence: baseMissing,
    });
    setAuditProofResult(proof);
  }

  function restoreSidebarAfterStory() {
    setIsSidebarOpen(typeof window !== 'undefined' ? window.innerWidth >= 768 : true);
  }

  async function executeStoryAnalyze(
    query: string,
    targetDocs: KnowledgeDocument[]
  ): Promise<AnalyzeIncidentResponse> {
    const payloadDocs = targetDocs.map((d) => ({
      id: d.id,
      title: d.title,
      fileName: d.fileName,
      fileType: d.fileType,
      category: d.category,
      content: d.content,
    }));

    const authHeaders = await getClientAuthHeaders();
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({
        workspaceId: AUTH_TIMEOUT_WORKSPACE.id,
        workspaceName: AUTH_TIMEOUT_WORKSPACE.name,
        query,
        documents: payloadDocs,
        history: [],
        preferLocalEngine: mode === 'local' && !health?.llmConfigured,
        useLiveCloudWatch: mode === 'aws' && health?.ingestionMode === 'LIVE',
      }),
    });

    if (!response.ok) {
      const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(errPayload.error || `Analysis endpoint failed (HTTP ${response.status})`);
    }

    const rawResult = (await response.json()) as AnalyzeIncidentResponse;
    const gated = enforceGroundedOutput(rawResult, payloadDocs);
    return gated.safeResponse;
  }

  async function handleStartStoryIncident() {
    if (isStoryRunning) return;
    setIsStoryRunning(true);
    setStoryError(null);
    setStoryStep4Result(null);
    setStoryEvidenceKind(null);
    setStoryCombinedDocs(AUTH_TIMEOUT_DOCUMENTS);
    try {
      const result = await executeStoryAnalyze(AUTH_DEFAULT_QUERY, AUTH_TIMEOUT_DOCUMENTS);
      setStoryStep2Result(result);
      setStoryStep('investigate');
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'Failed to analyze auth incident.');
    } finally {
      setIsStoryRunning(false);
    }
  }

  async function handleStoryRunCombinedEvidence(
    rawOutput: string,
    sourceKind: 'simulated-dns' | 'simulated-noisy' | 'custom-paste'
  ) {
    if (isStoryRunning) return;
    const outputBytes = new Blob([rawOutput]).size;
    if (outputBytes > MAX_PASTED_LOG_BYTES) {
      setStoryError(
        `Diagnostic output is ${Math.ceil(outputBytes / 1024)} KB, exceeding the ${Math.round(MAX_PASTED_LOG_BYTES / 1024)} KB limit.`
      );
      return;
    }
    setIsStoryRunning(true);
    setStoryError(null);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(11, 19);
    const fileName = `followup-evidence-${stamp}.log`;
    const category = inferDocumentCategory(fileName, 'log', rawOutput);
    const summary = summarizeDocument(fileName, category, rawOutput);
    const followupDoc: KnowledgeDocument = {
      id: createId('doc_story'),
      workspaceId: AUTH_WORKSPACE_ID,
      title: `Follow-up Diagnostic Output (${stamp})`,
      fileName,
      fileType: 'log',
      category,
      storageKey: `story/${fileName}`,
      sizeBytes: new Blob([rawOutput]).size,
      lineCount: rawOutput.split(/\r?\n/).length,
      content: rawOutput,
      summary,
      createdAt: new Date().toISOString(),
    };

    const nextDocs = [followupDoc, ...AUTH_TIMEOUT_DOCUMENTS];
    try {
      const result = await executeStoryAnalyze(
        `Re-evaluate root cause with newly supplied diagnostic output (${fileName}).`,
        nextDocs
      );
      setStoryCombinedDocs(nextDocs);
      setStoryStep4Result(result);
      setStoryEvidenceKind(sourceKind);
      setStoryStep('verdict');
    } catch (err) {
      setStoryError(
        err instanceof Error ? err.message : 'Failed to re-evaluate combined evidence.'
      );
    } finally {
      setIsStoryRunning(false);
    }
  }

  function handleSkipStory() {
    setStoryStep(null);
    setStoryError(null);
    restoreSidebarAfterStory();
  }

  async function handleFinishStory() {
    const finalResult = storyStep4Result ?? storyStep2Result;
    setStoryStep(null);
    setStoryError(null);
    restoreSidebarAfterStory();

    if (!finalResult) return;

    let targetWsId = AUTH_WORKSPACE_ID;
    let nextDocs = storyCombinedDocs;

    if (mode === 'aws') {
      let authWs =
        workspaces.find((w) => w.slug === AUTH_TIMEOUT_WORKSPACE.slug) ?? null;
      if (!authWs) {
        authWs = await backend.createWorkspace({
          name: AUTH_TIMEOUT_WORKSPACE.name,
          description: AUTH_TIMEOUT_WORKSPACE.description,
          environment: AUTH_TIMEOUT_WORKSPACE.environment,
        });
        setWorkspaces((prev) => [authWs!, ...prev]);
      }
      targetWsId = authWs.id;
      const existingDocs = await backend.listDocuments(authWs.id);
      if (existingDocs.length === 0) {
        const uploaded: KnowledgeDocument[] = [];
        for (const doc of storyCombinedDocs) {
          uploaded.push(
            await backend.uploadDocument({
              workspaceId: authWs.id,
              title: doc.title,
              fileName: doc.fileName,
              fileType: doc.fileType,
              category: doc.category,
              content: doc.content,
              summary: doc.summary,
            })
          );
        }
        nextDocs = uploaded;
      } else {
        nextDocs = existingDocs;
      }
    }

    setActiveWorkspaceId(targetWsId);
    setSelectedScenarioId('auth-timeout-ambiguous');
    setDocuments(nextDocs);
    setSelectedDocumentId(nextDocs[0]?.id ?? null);

    const now = new Date().toISOString();
    const sid = createId('sess');
    const userMsg: IncidentMessage = {
      id: createId('msg'),
      role: 'user',
      content: AUTH_DEFAULT_QUERY,
      timestamp: now,
      citations: [],
      sessionId: sid,
    };
    const assistantMsg: IncidentMessage = {
      id: createId('msg'),
      role: 'assistant',
      content: finalResult.answer,
      timestamp: now,
      citations: finalResult.citations,
      sessionId: sid,
    };
    const completed: IncidentSession = {
      id: sid,
      workspaceId: targetWsId,
      title: finalResult.sessionTitle,
      severity: finalResult.severity,
      status: 'investigating',
      verdict: finalResult.verdict,
      query: AUTH_DEFAULT_QUERY,
      summary: finalResult.summary,
      totalLatencyMs: finalResult.totalLatencyMs,
      overallConfidence: finalResult.overallConfidence,
      confidenceBreakdown: finalResult.confidenceBreakdown,
      refutedHypotheses: finalResult.refutedHypotheses,
      missingEvidence: finalResult.missingEvidence,
      rejectedCitations: finalResult.rejectedCitations,
      traceSteps: finalResult.traceSteps.map((s) => ({
        ...s,
        id: createId('step'),
        sessionId: sid,
      })),
      messages: [userMsg, assistantMsg],
      createdAt: now,
      updatedAt: now,
    };

    try {
      const persisted = await backend.saveSession(completed);
      setSessions((prev) => [persisted, ...prev]);
      setActiveSessionId(persisted.id);
      if (shouldAutoEscalateSession(persisted)) {
        const escalationItem = buildEscalationItemFromSession(persisted);
        setEscalationQueue((prev) => {
          const next = upsertEscalationItem(prev, escalationItem);
          saveEscalationQueue(next);
          return next;
        });
      }
    } catch {
      setSessions((prev) => [completed, ...prev]);
      setActiveSessionId(completed.id);
      if (shouldAutoEscalateSession(completed)) {
        const escalationItem = buildEscalationItemFromSession(completed);
        setEscalationQueue((prev) => {
          const next = upsertEscalationItem(prev, escalationItem);
          saveEscalationQueue(next);
          return next;
        });
      }
    }
  }

  async function handleStoryUploadCustomLog(fileList: FileList) {
    if (!activeWorkspace) return;
    setStoryError(null);
    const files = Array.from(fileList);
    const uploadedDocs: KnowledgeDocument[] = [];
    try {
      for (const file of files) {
        const ext = parseFileExtension(file.name);
        if (!ext) {
          throw new Error(`Unsupported file "${file.name}". Allowed: .md, .txt, .json, .log`);
        }
        if (file.size > MAX_UPLOADED_DOC_BYTES) {
          throw new Error(
            `File "${file.name}" exceeds the ${Math.round(MAX_UPLOADED_DOC_BYTES / 1024)} KB per-artifact limit.`
          );
        }
        const content = await file.text();
        if (new Blob([content]).size > MAX_UPLOADED_DOC_BYTES) {
          throw new Error(
            `File "${file.name}" exceeds the ${Math.round(MAX_UPLOADED_DOC_BYTES / 1024)} KB per-artifact limit.`
          );
        }
        const category = inferDocumentCategory(file.name, ext, content);
        const summary = summarizeDocument(file.name, category, content);
        const saved = await backend.uploadDocument({
          workspaceId: activeWorkspace.id,
          title: file.name.replace(/\.[^.]+$/, ''),
          fileName: file.name,
          fileType: ext,
          category,
          content,
          summary,
        });
        uploadedDocs.push(saved);
      }
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'Failed to upload custom log.');
      return;
    }

    setStoryStep(null);
    restoreSidebarAfterStory();
    const nextDocs = [...uploadedDocs, ...documents];
    setDocuments(nextDocs);
    if (uploadedDocs[0]) {
      setSelectedDocumentId(uploadedDocs[0].id);
    }
    await runIncidentAnalysis(
      `Analyze uploaded log (${uploadedDocs.map((d) => d.fileName).join(', ')}) and identify any supported root cause or missing evidence.`,
      nextDocs,
      activeWorkspace,
      true
    );
  }

  const isStoryActive = storyStep !== null;
  const isSignedIn = Boolean(user && mode === 'aws' && user.provider !== 'local');

  return (
    <div className="flex h-dvh w-full overflow-hidden overflow-x-hidden bg-[#F6F5F1] text-[#171715]">
      {!isStoryActive && isSidebarOpen && (
        <Sidebar
          isSignedIn={isSignedIn}
          isLoadingWorkspaces={isHydratingWorkspace}
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          documents={documents}
          selectedDocumentId={inspectedDocId ?? (activeMessages.length > 0 ? selectedDocumentId : null)}
          sessions={sessions}
          activeSessionId={activeSessionId}
          onSelectWorkspace={(id) => void handleSelectWorkspace(id)}
          onCreateWorkspace={handleCreateWorkspace}
          onDeleteWorkspace={handleDeleteWorkspace}
          onUploadFiles={handleUploadFiles}
          onDeleteDocument={handleDeleteDocument}
          onSelectDocument={handleInspectDocument}
          onDeleteSession={handleDeleteSession}
          onNewInvestigation={() => {
            setIsEscalationQueueOpen(false);
            setActiveSessionId(null);
            setInspectedDocId(null);
            setLiveSteps([]);
            setIsTraceOpen(false);
            setIsDrawerOpen(false);
            setRecheckOutcome(null);
            setRecheckDelta(null);
          }}
          escalationCount={pendingEscalationsCount}
          isEscalationQueueOpen={isEscalationQueueOpen}
          onOpenEscalationQueue={() => {
            setEscalationQueue(loadEscalationQueue());
            setIsEscalationQueueOpen((open) => !open);
          }}
          onCloseMobileDrawer={() => setIsSidebarOpen(false)}
          onSelectSession={(id) => {
            setIsEscalationQueueOpen(false);
            setActiveSessionId(id);
            setInspectedDocId(null);
            setIsTraceOpen(false);
            setLiveSteps([]);
            setLiveBreakdown(undefined);
            setLiveRefuted(undefined);
            setLiveMissing(undefined);
            setAuditProofResult(null);
            setRecheckOutcome(null);
            setRecheckDelta(null);
          }}
        />
      )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          workspace={isStoryActive ? AUTH_TIMEOUT_WORKSPACE : activeWorkspace}
          mode={mode}
          health={health}
          awsBackendState={awsBackendState}
          user={user}
          isSidebarOpen={isSidebarOpen}
          hideSidebarToggle={isStoryActive}
          hideModeToggle={isStoryActive}
          onToggleSidebar={() => setIsSidebarOpen((v) => !v)}
          onToggleMode={(next) => void handleToggleMode(next)}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onSignOut={() => {
            void backend.signOut().then(async () => {
              setMode('local');
              setAwsWakeState({
                status: 'idle',
                attempt: 0,
                maxAttempts: COLD_START_RETRY_LIMIT,
                message: '',
              });
              setSessions([]);
              setActiveSessionId(null);
              setLiveSteps([]);
              setStoryStep('alert');
              setIsSidebarOpen(false);
              await hydrateWorkspaceData('local', DEMO_WORKSPACE_ID, true);
            });
          }}
        />

        {awsWakeState.status === 'waking' && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[#9A3412]/35 bg-[#FFFBEB] px-4 py-2 font-sans text-xs text-[#9A3412]"
          >
            <span>
              {awsWakeState.message} (attempt {awsWakeState.attempt} of {awsWakeState.maxAttempts})
            </span>
          </div>
        )}

        {awsWakeState.status === 'error' && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B91C1C]/40 bg-[#FEF2F2] px-4 py-2 font-sans text-xs text-[#B91C1C]"
          >
            <span>{awsWakeState.message}</span>
            <button
              type="button"
              onClick={() => void connectAwsWithRetries()}
              className="shrink-0 rounded-[2px] border border-[#B91C1C]/40 bg-[#FFFFFF] px-3 py-1 font-sans text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
            >
              Retry
            </button>
          </div>
        )}

        <main className="flex min-h-0 min-w-0 flex-1 overflow-hidden overflow-x-hidden">
          {isStoryActive && storyStep ? (
            <StoryFlow
              isSignedIn={isSignedIn}
              currentStep={storyStep}
              isRunning={isStoryRunning}
              errorMessage={storyError}
              step2Result={storyStep2Result}
              step4Result={storyStep4Result}
              combinedDocs={storyCombinedDocs}
              evidenceSourceKind={storyEvidenceKind}
              onStartIncident={handleStartStoryIncident}
              onSelectStep={(step) => setStoryStep(step)}
              onRunCombinedEvidence={handleStoryRunCombinedEvidence}
              onSkipStory={handleSkipStory}
              onFinishStory={() => void handleFinishStory()}
              onTryCheckout502={() => {
                setStoryStep(null);
                setStoryError(null);
                restoreSidebarAfterStory();
                void handleRunDemoIncident('checkout-502');
              }}
              onUploadCustomLog={handleStoryUploadCustomLog}
            />
          ) : isEscalationQueueOpen ? (
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[#F6F5F1]">
            <EscalationQueuePanel
              items={escalationQueue}
              runbookGaps={runbookGaps}
              onReviewItem={handleUpdateEscalationReview}
              onSelectSession={(sid) => {
                setIsEscalationQueueOpen(false);
                if (sessions.some((s) => s.id === sid)) {
                  setActiveSessionId(sid);
                }
              }}
              onClose={() => setIsEscalationQueueOpen(false)}
            />
          </div>
          ) : (
          <>
          <IncidentChat
            isSignedIn={isSignedIn}
            workspace={activeWorkspace}
            session={activeSession}
            engineUsed={
              activeSession
                ? (sessionEngines[activeSession.id]?.engineUsed ?? 'local-engine')
                : engineUsed
            }
            fallbackReason={
              activeSession ? sessionEngines[activeSession.id]?.fallbackReason : undefined
            }
            messages={activeMessages}
            allCitations={allCitations}
            selectedCitationId={selectedCitationId}
            citationFocusSeq={citationFocusSeq}
            isDrawerOpen={isDrawerOpen}
            isTraceOpen={isTraceOpen}
            isAnalyzing={isAnalyzing || isHydratingWorkspace}
            documentCount={documents.length}
            documents={documents}
            selectedDocumentId={inspectedDocId}
            dependencyChain={activeDependencyChain}
            episodicRecall={activeEpisodicRecall}
            controlVerification={activeControlVerification}
            recheckOutcome={recheckOutcome}
            recheckDelta={recheckDelta}
            followupPrompts={activeFollowupPrompts}
            escalationItem={
              activeSession
                ? (escalationQueue.find((e) => e.sessionId === activeSession.id) ?? null)
                : null
            }
            pendingEscalationsCount={pendingEscalationsCount}
            coeSectionOverrides={
              activeSession ? (coeOverridesBySession[activeSession.id] ?? {}) : {}
            }
            onChangeCoeOverrides={(next) => {
              if (!activeSession) return;
              setCoeOverridesBySession((prev) => ({ ...prev, [activeSession.id]: next }));
            }}
            onReviewEscalation={handleUpdateEscalationReview}
            onOpenEscalationQueue={() => {
              setEscalationQueue(loadEscalationQueue());
              setIsEscalationQueueOpen(true);
            }}
            onSendQuery={handleSendQuery}
            onRecheckEvidence={handleRecheckEvidence}
            onUploadFiles={handleUploadFiles}
            onUpdateStatus={handleUpdateStatus}
            onOpenCitation={handleOpenCitation}
            onReturnToLogs={() => {
              setActiveSessionId(null);
              setInspectedDocId(null);
              setLiveSteps([]);
              setIsTraceOpen(false);
              setIsDrawerOpen(false);
              setRecheckOutcome(null);
              setRecheckDelta(null);
            }}
            onToggleDrawer={() => setIsDrawerOpen((o) => !o)}
            onToggleTrace={() => setIsTraceOpen((o) => !o)}
            onRunBaselineCheck={() => {
              if (!activeSession) return;
              const result = runControlVerification(activeSession);
              setControlVerifications((prev) => ({
                ...prev,
                [activeSession.id]: result,
              }));
            }}
            onExportPostMortem={() => {
              if (activeSession) {
                downloadPostMortemMarkdown(activeSession, activeWorkspace, allCitations, {
                  dependencyChain: activeDependencyChain,
                  controlVerification: activeControlVerification,
                  sectionOverrides: coeOverridesBySession[activeSession.id],
                });
              }
            }}
            onLaunchScenario={(id) => {
              setIsEscalationQueueOpen(false);
              void handleRunDemoIncident(id);
            }}
            onRunSampleLog={(sample) => {
              setIsEscalationQueueOpen(false);
              void handleRunCustomSample(sample);
            }}
          />

          {isTraceOpen && (
            <ReasoningTrace
              steps={displayedSteps}
              totalLatencyMs={liveLatencyMs || activeSession?.totalLatencyMs || 0}
              liveElapsedMs={liveElapsedMs}
              overallConfidence={
                auditProofResult?.confidenceBreakdown.finalScore ??
                (liveConfidence || activeSession?.overallConfidence || 0)
              }
              verdict={activeSession?.verdict}
              confidenceBreakdown={
                auditProofResult?.confidenceBreakdown ??
                liveBreakdown ??
                activeSession?.confidenceBreakdown
              }
              refutedHypotheses={liveRefuted ?? activeSession?.refutedHypotheses}
              missingEvidence={liveMissing ?? activeSession?.missingEvidence}
              auditProofActive={Boolean(auditProofResult)}
              auditRejectedCitations={auditProofResult?.rejectedCitations ?? []}
              engineUsed={
                activeSession
                  ? (sessionEngines[activeSession.id]?.engineUsed ?? 'local-engine')
                  : engineUsed
              }
              isAnalyzing={isAnalyzing}
              onToggleAuditProof={handleToggleAuditProof}
              onOpenCitation={handleOpenCitation}
            />
          )}
          </>
          )}
        </main>
      </div>

      <AuthGateModal
        isOpen={authModalOpen}
        amplifyConfigured={Boolean(health?.amplifyConfigured)}
        gen3Configured={Boolean(health?.gen3Configured)}
        llmConfigured={Boolean(health?.llmConfigured)}
        awsBackendState={awsBackendState}
        awsService={getBackendService('aws', health?.backendProvider)}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(signedInUser) => {
          setUser(signedInUser);
          setMode('aws');
          setStoryStep(null);
          restoreSidebarAfterStory();
          void hydrateWorkspaceData('aws', undefined, false, health?.backendProvider);
        }}
        onSwitchToLocal={() => {
          setMode('local');
          void hydrateWorkspaceData('local', DEMO_WORKSPACE_ID, true);
        }}
      />
    </div>
  );
}

export function OpsTraceDashboard() {
  return (
    <DashboardErrorBoundary>
      <OpsTraceDashboardInner />
    </DashboardErrorBoundary>
  );
}

export default OpsTraceDashboard;
