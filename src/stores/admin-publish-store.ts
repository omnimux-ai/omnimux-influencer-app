import { getActiveLocale } from '@/domain/i18n';
import { create } from 'zustand';
import {
  buildMockExtractedElements,
  buildMockPublishedTemplate,
  classifyAdminPublishError,
  countActiveAdminPublishJobs,
  isAdminPublishJobActive,
  mergeAdminPublishJobs,
  normalizeAdminPublishExtractElements,
  parseAdminPublishJobDto,
  validateAdminPublishLinkInput,
  type AdminPublishExtractElement,
  type AdminPublishJobDto,
  type AdminPublishedTemplateDto,
} from '@/domain/influencer/admin-template-publish';
import { gatewayApi } from '@/services/api/gateway-client';
import { useAuthStore } from './auth-store';
import { useWorkbenchStore } from './workbench-store';

const POLL_INTERVAL_MS = 3_500;
const MAX_CONSECUTIVE_POLL_ERRORS = 5;

export type EnqueueAdminPublishResult =
  | { kind: 'enqueued'; job: AdminPublishJobDto }
  | { kind: 'duplicate'; template: AdminPublishedTemplateDto; message: string }
  | { kind: 'in_progress'; message: string }
  | { kind: 'scope_required'; message: string }
  | { kind: 'error'; message: string };

interface AdminPublishState {
  scopeKey: string;
  jobs: AdminPublishJobDto[];
  submitting: boolean;
  syncing: boolean;
  scopeDeniedByServer: boolean;

  ensureScope: () => void;
  clearScopeDeniedByServer: () => void;
  enqueueLink: (
    rawInput: string,
    extractElements?: readonly AdminPublishExtractElement[],
  ) => Promise<EnqueueAdminPublishResult>;
  syncJobs: () => Promise<void>;
  retryJob: (jobId: string) => Promise<EnqueueAdminPublishResult>;
  dismissJob: (jobId: string) => void;
  clearFinishedJobs: () => void;
}

let scopeEpoch = 0;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let inFlightSync = false;
let consecutivePollErrors = 0;
let mockJobSeq = 0;

const dismissedJobIds = new Set<string>();
const seenSucceededIds = new Set<string>();
const mockPublishedByKey = new Map<string, AdminPublishedTemplateDto>();
const mockTimers = new Set<ReturnType<typeof setTimeout>>();

function currentScopeKey(): string {
  const auth = useAuthStore.getState();
  return `${auth.dataMode}:${auth.accountKey ?? 'guest'}`;
}

function stopPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function clearMockTimers(): void {
  for (const timer of mockTimers) {
    clearTimeout(timer);
  }
  mockTimers.clear();
}

function startPolling(syncFn: () => Promise<void>): void {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    void syncFn();
  }, POLL_INTERVAL_MS);
}

function hasActiveJobForDedupeKey(jobs: readonly AdminPublishJobDto[], dedupeKey: string): boolean {
  for (const job of jobs) {
    if (!isAdminPublishJobActive(job.status)) continue;
    const validated = validateAdminPublishLinkInput(job.source_url);
    if (validated.ok && validated.dedupeKey === dedupeKey) {
      return true;
    }
  }
  return false;
}

export const useAdminPublishStore = create<AdminPublishState>((set, get) => ({
  scopeKey: currentScopeKey(),
  jobs: [],
  submitting: false,
  syncing: false,
  scopeDeniedByServer: false,

  ensureScope() {
    const nextScope = currentScopeKey();
    if (get().scopeKey === nextScope) return;
    scopeEpoch += 1;
    stopPolling();
    clearMockTimers();
    inFlightSync = false;
    consecutivePollErrors = 0;
    dismissedJobIds.clear();
    seenSucceededIds.clear();
    mockPublishedByKey.clear();
    set({
      scopeKey: nextScope,
      jobs: [],
      submitting: false,
      syncing: false,
      scopeDeniedByServer: false,
    });
  },

  clearScopeDeniedByServer() {
    set({ scopeDeniedByServer: false });
  },

  async enqueueLink(rawInput, extractElements) {
    get().ensureScope();
    if (get().submitting) {
      return {
        kind: 'in_progress',
        message: getActiveLocale() === 'en' ? 'Submitting previous link. Please wait.' : '正在提交上一条链接，请稍候',
      };
    }

    const validated = validateAdminPublishLinkInput(rawInput);
    if (!validated.ok) {
      return { kind: 'error', message: validated.reason };
    }

    const normalizedElements = normalizeAdminPublishExtractElements(extractElements);
    const auth = useAuthStore.getState();
    const myEpoch = scopeEpoch;

    if (hasActiveJobForDedupeKey(get().jobs, validated.dedupeKey)) {
      return {
        kind: 'in_progress',
        message: getActiveLocale() === 'en' ? 'This link is already being published.' : '该链接正在发布处理中，请稍候',
      };
    }

    if (auth.dataMode === 'mock') {
      const existing = mockPublishedByKey.get(validated.dedupeKey);
      if (existing) {
        return {
          kind: 'duplicate',
          template: existing,
          message:
          getActiveLocale() === 'en'
            ? 'A template from this link already exists.'
            : '该链接已发布过模板，无需重复发布',
        };
      }
      const now = new Date().toISOString();
      mockJobSeq += 1;
      const job: AdminPublishJobDto = {
        id: `mock_job_${mockJobSeq}`,
        surface: 'app',
        source_url: validated.url,
        platform: validated.platform,
        status: 'queued',
        stage: 'publishing_template',
        extract_elements: normalizedElements.length > 0 ? normalizedElements : undefined,
        extracted_elements:
          normalizedElements.length > 0
            ? normalizedElements.map((element) => ({ element, status: 'queued' as const }))
            : undefined,
        created_at: now,
        updated_at: now,
      };
      set((state) => ({
        jobs: mergeAdminPublishJobs([job], state.jobs, dismissedJobIds),
      }));

      const runTimer = setTimeout(() => {
        mockTimers.delete(runTimer);
        if (myEpoch !== scopeEpoch) return;
        set((state) => ({
          jobs: state.jobs.map((item) =>
            item.id === job.id && item.status === 'queued'
              ? { ...item, status: 'running', updated_at: new Date().toISOString() }
              : item,
          ),
        }));
      }, 300);
      mockTimers.add(runTimer);

      if (normalizedElements.length > 0) {
        const extractTimer = setTimeout(() => {
          mockTimers.delete(extractTimer);
          if (myEpoch !== scopeEpoch || dismissedJobIds.has(job.id)) return;
          const mockRes = buildMockPublishedTemplate(validated);
          set((state) => ({
            jobs: state.jobs.map((item) =>
              item.id === job.id
                ? {
                    ...item,
                    status: 'running',
                    stage: 'extracting_elements',
                    template: mockRes.template,
                    category_label: mockRes.category_label,
                    extracted_elements: normalizedElements.map((element) => ({
                      element,
                      status: 'running' as const,
                    })),
                    updated_at: new Date().toISOString(),
                  }
                : item,
            ),
          }));
        }, 900);
        mockTimers.add(extractTimer);
      }

      const doneTimer = setTimeout(
        () => {
          mockTimers.delete(doneTimer);
          if (myEpoch !== scopeEpoch || dismissedJobIds.has(job.id)) return;
          const mockRes = buildMockPublishedTemplate(validated);
          mockPublishedByKey.set(validated.dedupeKey, mockRes.template);
          seenSucceededIds.add(job.id);
          set((state) => ({
            jobs: state.jobs.map((item) =>
              item.id === job.id
                ? {
                    ...item,
                    status: 'succeeded',
                    stage: undefined,
                    template: mockRes.template,
                    category_label: mockRes.category_label,
                    extracted_elements:
                      normalizedElements.length > 0
                        ? buildMockExtractedElements(normalizedElements, mockRes.template.id)
                        : undefined,
                    updated_at: new Date().toISOString(),
                  }
                : item,
            ),
          }));
        },
        normalizedElements.length > 0 ? 1_800 : 1_500,
      );
      mockTimers.add(doneTimer);

      return { kind: 'enqueued', job };
    }

    if (!auth.token) {
      return {
        kind: 'error',
        message: getActiveLocale() === 'en' ? 'Session expired. Please sign in again.' : '登录状态已过期，请重新登录',
      };
    }

    set({ submitting: true });
    try {
      const res = await gatewayApi.publishAdminExploreTemplateFromLinkAsync(auth.token, {
        url: validated.url,
        ...(normalizedElements.length > 0 ? { extract_elements: normalizedElements } : {}),
      });
      if (myEpoch !== scopeEpoch) {
        return {
          kind: 'error',
          message: getActiveLocale() === 'en' ? 'Account changed. Please try again.' : '账号状态已切换，请重试',
        };
      }
      const parsedJob = parseAdminPublishJobDto(res?.job);
      if (!parsedJob) {
        return {
          kind: 'error',
          message:
            getActiveLocale() === 'en'
              ? 'Unexpected job response. Check Home shortly.'
              : '服务返回任务信息异常，请稍后到首页确认是否已发布',
        };
      }
      consecutivePollErrors = 0;
      set((state) => ({
        scopeDeniedByServer: false,
        jobs: mergeAdminPublishJobs(state.jobs, [parsedJob], dismissedJobIds),
      }));
      startPolling(get().syncJobs);
      return { kind: 'enqueued', job: parsedJob };
    } catch (err) {
      if (myEpoch !== scopeEpoch) {
        return {
          kind: 'error',
          message: getActiveLocale() === 'en' ? 'Account changed. Please try again.' : '账号状态已切换，请重试',
        };
      }
      const outcome = classifyAdminPublishError(err);
      if (outcome.kind === 'duplicate') {
        return {
          kind: 'duplicate',
          template: outcome.duplicate.existingTemplate,
          message: outcome.message,
        };
      }
      if (outcome.kind === 'in_progress') {
        void get().syncJobs();
        return { kind: 'in_progress', message: outcome.message };
      }
      if (outcome.kind === 'scope_required') {
        stopPolling();
        set({ scopeDeniedByServer: true });
        return { kind: 'scope_required', message: outcome.message };
      }
      return { kind: 'error', message: outcome.message };
    } finally {
      if (myEpoch === scopeEpoch) {
        set({ submitting: false });
      }
    }
  },

  async syncJobs() {
    get().ensureScope();
    const auth = useAuthStore.getState();
    if (
      auth.dataMode !== 'live' ||
      !auth.token ||
      auth.isGuest ||
      !auth.isAdmin ||
      !auth.canPublishTemplates
    ) {
      stopPolling();
      return;
    }
    if (inFlightSync) {
      return;
    }

    const myEpoch = scopeEpoch;
    inFlightSync = true;
    set({ syncing: true });
    try {
      const res = await gatewayApi.fetchAdminExplorePublishJobs(auth.token, 30);
      if (myEpoch !== scopeEpoch) return;

      const rawJobs = Array.isArray(res?.jobs) ? res.jobs : null;
      if (!rawJobs) {
        consecutivePollErrors += 1;
        if (consecutivePollErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
          stopPolling();
        }
        return;
      }
      const remoteJobs: AdminPublishJobDto[] = [];
      for (const entry of rawJobs) {
        const parsed = parseAdminPublishJobDto(entry);
        if (parsed) remoteJobs.push(parsed);
      }

      // Read local snapshot after await so concurrent enqueueLink() calls are seen.
      const prevJobsById = new Map(get().jobs.map((item) => [item.id, item]));
      const hadLocalJobs = prevJobsById.size > 0;
      consecutivePollErrors = 0;
      let hasNewSuccess = false;
      for (const remoteJob of remoteJobs) {
        if (remoteJob.status !== 'succeeded') continue;
        const prev = prevJobsById.get(remoteJob.id);
        if (prev && isAdminPublishJobActive(prev.status) && !seenSucceededIds.has(remoteJob.id)) {
          hasNewSuccess = true;
        } else if (!prev && !hadLocalJobs) {
          seenSucceededIds.add(remoteJob.id);
        }
        seenSucceededIds.add(remoteJob.id);
      }

      const nextJobs = mergeAdminPublishJobs(get().jobs, remoteJobs, dismissedJobIds);
      set({ jobs: nextJobs, scopeDeniedByServer: false });

      if (hasNewSuccess) {
        const wb = useWorkbenchStore.getState();
        void wb.loadExploreFeed({ category: wb.exploreCategory, refresh: true });
      }

      if (countActiveAdminPublishJobs(nextJobs) > 0) {
        startPolling(get().syncJobs);
      } else {
        stopPolling();
      }
    } catch (err) {
      if (myEpoch !== scopeEpoch) return;
      const outcome = classifyAdminPublishError(err);
      if (outcome.kind === 'scope_required') {
        stopPolling();
        set({ scopeDeniedByServer: true });
        return;
      }
      if (outcome.kind === 'forbidden') {
        stopPolling();
        return;
      }
      consecutivePollErrors += 1;
      if (consecutivePollErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
        stopPolling();
      }
    } finally {
      if (myEpoch === scopeEpoch) {
        inFlightSync = false;
        set({ syncing: false });
      }
    }
  },

  async retryJob(jobId) {
    get().ensureScope();
    const target = get().jobs.find((item) => item.id === jobId);
    if (!target) {
      return {
        kind: 'error',
        message: getActiveLocale() === 'en' ? 'Job not found to retry' : '未找到待重试的任务',
      };
    }
    const result = await get().enqueueLink(target.source_url, target.extract_elements);
    if (result.kind === 'enqueued' && result.job.id !== jobId) {
      get().dismissJob(jobId);
    }
    return result;
  },

  dismissJob(jobId) {
    dismissedJobIds.add(jobId);
    set((state) => ({
      jobs: state.jobs.filter((item) => item.id !== jobId),
    }));
  },

  clearFinishedJobs() {
    set((state) => {
      const kept: AdminPublishJobDto[] = [];
      for (const item of state.jobs) {
        if (isAdminPublishJobActive(item.status)) {
          kept.push(item);
        } else {
          dismissedJobIds.add(item.id);
        }
      }
      return { jobs: kept };
    });
  },
}));
