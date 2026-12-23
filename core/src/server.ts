import { initSentry, Sentry } from './lib/sentry';
initSentry(); // must run before express/other modules are set up

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import crypto from 'crypto';
import { env } from './config/env';
import { supabaseAdmin } from './lib/supabaseAdmin';
import { generateContent } from './services/aiRouter';
import type { AgentTurn } from './services/agentTools';
import { projectProposalFrom, buildAgentTimeoutSummary, AGENT_MAX_TOOL_STEPS, AGENT_MAX_TOOL_STEPS_PAID } from './services/agentTools';
import type { ToolStep } from './services/agentTools';
import { RUN_HARD_LIMIT_MS, isUnfinishedReply, withProgressNote, splitProgressNote, raceTimeLimit } from './services/agentProgress';
import { getHistoryFromDb, saveMessageToDb, deleteSessionHistory } from './services/chatHistory';
import { touchSession, listSessions, deleteSession } from './services/sessions';
import { parseModelTag, listModelsForClient, tagForModel, findModelForApi, listModelsForApi, REGISTRY } from './services/modelRegistry';
import { resolveDefaultModelForTier } from './services/modelDefaults';
import { resolveRoutedModel, normalizePreference, usageFraction } from './services/modelRouting';
import { getSiteAiSettings, saveSiteAiSettings, getProjectOwnerAndHosts, takeDailyRequest, visitorWithinRate, SiteAiError } from './services/siteAi';
import { slugFromSiteHost, publishedSiteUrl } from './services/siteHost';
import { ensureSiteSubdomain } from './services/siteSubdomain';
import { cleanVisitorMessages, originAllowed, buildSiteAiPrompt } from './services/siteAiPolicy';
import { cleanCollectionName, cleanRow, cleanLimit } from './services/siteDataPolicy';
import { recordHit } from './services/projectServerHits';
import { getServerSettings, saveServerSettings, ensureServerRunning, proxyToServer, publicServerBlocker, ProjectServerError } from './services/projectServer';
import { cleanServerPath, cleanQueryString, buildForwardHeaders, planAllowsServer, ALLOWED_METHODS, REQUEST_BODY_MAX } from './services/projectServerPolicy';
import { getRules, listCollections, saveRules, listRows, ownerListRows, addRow, ownerAddRow, ownerDeleteRow, visitorAllowed } from './services/siteData';
import { consumeCredits, getCreditsRemaining, logUsage, getUsageLog, checkModelRequestCap, getUserPlan, getUserTier, getAiUsageState, recordAiUsage, chargeUserByApiKey, convertWalletToCredits } from './services/credits';
import { computeCostUsd } from './config/modelPricing';
import { acquireAiRunSlot, releaseAiRunSlot } from './services/aiRunSlots';
import { PLAN_LIMITS } from './config/planLimits';
import { clampPercent } from './config/usageWindows';
import { modelTierAllowed, shouldEnforcePaidUsage, usageLimitResponse, usageBudgetReached } from './services/usagePolicy';
import { getTurnChanges, revertTurn, revertFileToPreviousVersion } from './services/versioning';
import { initializePaystackTransaction } from './services/paystackCheckout';
import { requestCookieHeader, rewriteSetCookies } from './services/projectServerCookies';
import { confirmPaystackPayment, confirmRecentPayments, isValidReference } from './services/paystackConfirm';
import { runSecurityCheck, SECURITY_CHECK_CREDIT_COST } from './services/securityCheck';
import { buildPublicEnvScript } from './services/publicEnv';
import { listProjectEnvVars, upsertProjectEnvVar, deleteProjectEnvVar } from './services/projectEnvVars';
import {
  saveGithubToken,
  deleteGithubToken,
  hasGithubToken,
  listGithubRepos,
  linkProjectToRepo,
  getProjectGithubLink,
  pushProjectToGithub,
  importRepoIntoProject,
} from './services/github';
import {
  listProjectFiles,
  readProjectFile,
  readProjectFilePublic,
  writeProjectFile,
  createProjectFolder,
  deleteProjectFile,
  publishProject,
  getProjectIdBySlug,
  getProjectOwnerId,
  assertProjectOwnership,
  ProjectAccessError,
  hasPublishedBuild,
  readPublishedBuildFile,
} from './services/projectFs';
import { buildProjectForPublish } from './services/projectRuntime';
import { hasFaviconLink } from './services/siteIcon';
import { getProjectPwaConfig, setProjectPwaEnabled, getProjectPwaColors, buildPwaManifest, buildPwaServiceWorker, getProjectPwaIconPublicUrl, getProjectPwaIconPng, uploadProjectPwaIcon, removeProjectPwaIcon, PwaIconError } from './services/pwa';
import { warnFlagOwner, WarningError } from './services/abuseWarning';
import { getUserStorage, StorageFullError } from './services/storageUsage';
import { listSnapshots, saveSnapshot, restoreSnapshot, deleteSnapshot, snapshotAfterPublish, SnapshotError } from './services/projectSnapshots';
import { recordSiteView, getSiteViewStats } from './services/siteViews';
import { shouldCountView } from './services/siteViewsPolicy';
import { getAccountSuspension, isProjectOwnerSuspended, forgetSuspensionCache } from './services/accountSuspension';
import { createAccountExport } from './services/accountExport';
import { deleteAccount, confirmationMatches } from './services/accountDeletion';
import { scanPromptInBackground, scanPublishedProjectInBackground } from './services/abuseFlags';
import { DomainError, getProjectIdByCustomDomain, addCustomDomain, verifyCustomDomain, removeCustomDomain } from './services/customDomains';
import { getProjectRole, assertProjectRole, ProjectRoleError } from './services/projectCollaboration';
import { authorizeProjectAi } from './services/projectCollaborationLogic';
import { requireAuth, type AuthedRequest } from './middleware/auth';
import { createMcpRouter } from './services/mcpServer';
import { rateLimit } from './middleware/rateLimit';

const PWA_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#09090B"/><circle cx="256" cy="256" r="218" fill="none" stroke="#8B5CF6" stroke-width="22" opacity=".35"/><path d="M126 326V186l56 56 74-106 74 106 56-56v140" fill="none" stroke="#D946C6" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/><circle cx="126" cy="326" r="22" fill="#D946C6"/><circle cx="256" cy="136" r="22" fill="#8B5CF6"/><circle cx="386" cy="326" r="22" fill="#00A3FF"/></svg>';

const app = express();
// Trust exactly the proxies we run behind, so req.ip cannot be spoofed with a forged X-Forwarded-For.
app.set('trust proxy', env.TRUST_PROXY_HOPS);
app.use(helmet());
// API-key callers may be hosted on any origin. Authentication is explicit via
// Authorization: Bearer kx_live_/kx_test_ — no browser session cookie is used.
// Keep credentials disabled so reflecting arbitrary origins cannot authorize
// ambient browser credentials.
app.use(cors({ origin: true, credentials: false }));
app.use(express.json({ limit: '8mb' }));
// AI-app connector (Claude, ChatGPT). Mounted early so the site catch-all handlers can never answer /.well-known or /mcp.
app.use(createMcpRouter());
function applyPublishedSiteSecurity(req: express.Request, res: express.Response) {
  res.removeHeader('X-Frame-Options');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https:",
      "style-src 'self' 'unsafe-inline' https:",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https:",
      "connect-src 'self' https: wss:",
      `frame-ancestors 'self' ${env.ALLOWED_ORIGINS.join(' ')}`,
    ].join('; ')
  );
}


// Lightweight deployment/uptime check. This endpoint is only for NeuroCore/API
// hosts; published/custom domains must fall through to their site handlers.
function isApiInternalHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === env.GATEWAY_HOSTNAME ||
    hostname.endsWith('.vercel.app') ||
    hostname.endsWith('.vercel.run')
  );
}

app.get('/', (req, res, next) => {
  if (!isApiInternalHost(req.hostname.toLowerCase())) return next();
  res.status(200).json({ ok: true, service: 'KX-Neurocore', status: 'online' });
});

app.get('/health', (_req, res) => {
  res.status(200).json({ ok: true, service: 'KX-Neurocore' });
});

async function handleFsError(res: express.Response, error: unknown) {
  if (error instanceof ProjectAccessError) {
    // Expected access-control rejection, not a bug — no Sentry report.
    res.status(403).json({ success: false, error: error.message });
    return;
  }
  if (error instanceof ProjectRoleError) {
    // Expected permission refusal ("You need viewer access…"), not a bug — no Sentry report.
    res.status(403).json({ success: false, error: error.message });
    return;
  }
  if (error instanceof SiteAiError) {
    res.status(error.status).json({ success: false, error: error.message });
    return;
  }
  if (error instanceof SnapshotError) {
    res.status(error.status).json({ success: false, error: error.message });
    return;
  }
  if (error instanceof StorageFullError) {
    // Expected plan limit, not a bug.
    res.status(413).json({ success: false, error: error.message, code: 'storage_full' });
    return;
  }
  console.error('Project FS error:', error);
  Sentry.captureException(error, { tags: { route: res.req?.path } });
  // Cloud Run can freeze/scale an instance down right after the response is
  // sent, and Sentry delivers events asynchronously in the background —
  // without this flush, errors on a scaled-down instance can silently never
  // reach Sentry at all. 2s cap so a slow network never hangs the response.
  await Sentry.flush(2000).catch(() => {});
  res.status(500).json({ success: false, error: 'Internal error.' });
}

// Same reporting + flush pattern as handleFsError, for routes that build
// their own status code / message instead of the generic "Internal error."
async function reportError(
  res: express.Response,
  status: number,
  message: string,
  error: unknown,
  logLabel: string
) {
  console.error(logLabel, error);
  Sentry.captureException(error, { tags: { route: res.req?.path } });
  await Sentry.flush(2000).catch(() => {});
  res.status(status).json({ success: false, error: message });
}

function formatAgentError(error: any): string {
  const status = error?.status ?? error?.statusCode ?? error?.response?.status;
  const code = String(error?.code ?? '');
  const message = String(error?.message ?? error ?? '');
  const headers = error?.headers ?? error?.response?.headers;

  const headerValue = (name: string): string | undefined => {
    if (!headers) return undefined;
    if (typeof headers.get === 'function') {
      return headers.get(name) ?? headers.get(name.toLowerCase()) ?? undefined;
    }
    return headers[name] ?? headers[name.toLowerCase()];
  };

  if (status === 429 || /429|rate.?limit|quota|daily limit/i.test(message)) {
    const resetHeader = headerValue('x-ratelimit-reset') ?? headerValue('x-ratelimit-reset-requests');
    const retryAfter = headerValue('retry-after');
    let resetText = resetHeader ?? '';

    if (resetText && /^\d+(?:\.\d+)?$/.test(resetText)) {
      const numeric = Number(resetText);
      if (numeric > 1_000_000_000) {
        resetText = new Date(numeric * 1000).toLocaleTimeString();
      }
    }

    if (!resetText && retryAfter) {
      const seconds = Number.parseFloat(retryAfter.replace(/s$/i, ''));
      if (Number.isFinite(seconds) && seconds > 0) {
        resetText = new Date(Date.now() + seconds * 1000).toLocaleTimeString();
      } else {
        resetText = retryAfter;
      }
    }

    const embeddedReset = message.match(/(?:retry|reset)[^\d]{0,30}(?:in|at)\s+([^,.]+)/i)?.[1];
    resetText ||= embeddedReset || '';

    return resetText
      ? `Daily provider limit reached. Try again after ${resetText}.`
      : 'Daily provider limit reached. The provider did not return a reset time; please try again later.';
  }

  if (
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT' ||
    error?.name === 'AbortError' ||
    /timed? ?out|timeout/i.test(message)
  ) {
    return 'The AI provider timed out before completing the request. Please try again.';
  }

  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|provider.*down|service unavailable/i.test(`${code} ${message}`)
  ) {
    return 'The AI provider is currently unavailable. Please try again shortly.';
  }

  return message || 'The AI provider returned an unexpected error.';
}

// --- Public OpenAI-compatible API ---------------------------------------
// These routes are deliberately separate from the internal Kai workspace
// endpoint above. API-key callers cannot access project files or terminal tools.
app.get('/api/v1/models', requireAuth, (_req, res) => {
  res.json({ object: 'list', data: listModelsForApi() });
});

app.post('/api/v1/chat/completions', requireAuth, rateLimit, async (req: AuthedRequest, res) => {
  const { model: modelName, messages, stream = false } = req.body ?? {};
  const userId = req.user!.id;

  if (!modelName || typeof modelName !== 'string') {
    res.status(400).json({ error: { message: 'model is required', type: 'invalid_request_error', param: 'model' } });
    return;
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: { message: 'messages must be a non-empty array', type: 'invalid_request_error', param: 'messages' } });
    return;
  }

  const selected = findModelForApi(modelName);
  if (!selected) {
    res.status(400).json({
      error: {
        message: `Unknown model "${modelName}". Use GET /api/v1/models to list supported models.`,
        type: 'invalid_request_error',
        param: 'model',
      },
    });
    return;
  }

  const normalized = messages.slice(-40).map((message: any) => {
    const role = message?.role;
    const text = typeof message?.content === 'string' ? message.content : '';
    return { role, text };
  }).filter((message: any) => (message.role === 'user' || message.role === 'assistant' || message.role === 'system') && message.text);

  const latestUser = [...normalized].reverse().find((message: any) => message.role === 'user');
  if (!latestUser) {
    res.status(400).json({ error: { message: 'messages must contain at least one user message', type: 'invalid_request_error', param: 'messages' } });
    return;
  }

  const systemPrompt = normalized.filter((message: any) => message.role === 'system').map((message: any) => message.text).join('\n\n');
  const history: AgentTurn[] = normalized
    .filter((message: any) => message.role === 'user' || message.role === 'assistant')
    .slice(0, -1)
    .map((message: any) => ({ role: message.role === 'assistant' ? 'model' : 'user', text: message.text }));
  const prompt = systemPrompt ? `${systemPrompt}\n\n${latestUser.text}` : latestUser.text;

  const selectedTier = await getUserTier(userId);
  if (selected.minTier === 'pro_plus' && selectedTier !== 'free' && !modelTierAllowed(selectedTier, selected.minTier)) {
    res.status(403).json({ error: { code: 'model_requires_pro_plus', message: `${selected.label} requires Prime. Upgrade your plan to use this model.` } }); return;
  }
  if (selected.requiresPaidPlan && selectedTier === 'free') {
    res.status(402).json({ error: { message: `${selected.label} requires a paid KingxTech plan.`, type: 'billing_error' } }); return;
  }

  if (selected.requestCap) {
    try {
      const capCheck = await checkModelRequestCap(userId, selected.code, selected.requestCap);
      if (!capCheck.ok) {
        res.status(402).json({
          error: {
            message: `${selected.label} is limited to ${selected.requestCap} API requests/month; this key has used ${capCheck.used}.`,
            type: 'rate_limit_error',
          },
        });
        return;
      }
    } catch (error) {
      await reportError(res, 500, 'Failed to check model usage limit', error, 'Public API request cap error:');
      return;
    }
  }

  const USD_PER_CREDIT = 0.01;
  try {
    const charge = await chargeUserByApiKey(userId, selected.creditCost * USD_PER_CREDIT);
    if (!charge.allowed) {
      res.status(402).json({
        error: {
          message: `Insufficient wallet balance — need ${(selected.creditCost * USD_PER_CREDIT).toFixed(2)}, have ${charge.balance.toFixed(2)}.`,
          type: 'billing_error',
        },
      });
      return;
    }

    const result = await generateContent(
      prompt,
      selected.provider,
      selected.modelId,
      history,
      { userId, publicApi: true },
    );

    await logUsage(userId, selected.provider, selected.code, selected.creditCost);

    const responseBody = {
      id: `kx-${crypto.randomUUID()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: selected.modelId,
      choices: [{
        index: 0,
        message: { role: 'assistant', content: result.text },
        finish_reason: 'stop',
      }],
    };

    if (stream) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`data: ${JSON.stringify({
        id: responseBody.id,
        object: 'chat.completion.chunk',
        created: responseBody.created,
        model: responseBody.model,
        choices: [{ index: 0, delta: { role: 'assistant', content: result.text }, finish_reason: null }],
      })}\n\n`);
      res.write(`data: ${JSON.stringify({
        id: responseBody.id,
        object: 'chat.completion.chunk',
        created: responseBody.created,
        model: responseBody.model,
        choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    res.json(responseBody);
  } catch (error) {
    await reportError(res, 502, 'AI provider request failed', error, 'Public API generation error:');
  }
});


// --- AI for your site (public chatbot endpoint) ---------------------------
// The owner turns it on in Site Settings. The site's own JavaScript calls
// POST /api/public/ai/<projectId>/chat with no key; the backend uses the owner's
// account, so the key never appears in the page. Limits: same-site origin only,
// a daily cap, a per-visitor rate, and the owner's wallet (checked every time).
app.get('/api/projects/:projectId/ai', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await assertProjectRole(req.user!.id, req.params.projectId, 'owner');
    const tier = await getUserTier(req.user!.id);
    const models = REGISTRY
      .filter((m) => modelTierAllowed(tier, m.minTier) && (!m.requiresPaidPlan || tier !== 'free'))
      .map((m) => ({ code: m.code, label: m.label, costUsd: Math.round(m.creditCost * 0.01 * 100) / 100 }));
    res.json({ success: true, settings: await getSiteAiSettings(req.params.projectId), models });
  } catch (error) {
    if (error instanceof ProjectRoleError) { res.status(403).json({ success: false, error: error.message }); return; }
    await handleFsError(res, error);
  }
});

app.put('/api/projects/:projectId/ai', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const settings = await saveSiteAiSettings(req.user!.id, req.params.projectId, req.body);
    const model = findModelForApi(settings.modelCode);
    if (settings.enabled && !model) throw new SiteAiError('Unknown model. Pick one from the list.');
    res.json({ success: true, settings });
  } catch (error) {
    if (error instanceof ProjectRoleError) { res.status(403).json({ success: false, error: error.message }); return; }
    await handleFsError(res, error);
  }
});

app.post('/api/public/ai/:projectId/chat', async (req, res) => {
  const unavailable = (status: number, message: string) => res.status(status).json({ success: false, error: message });
  const projectId = req.params.projectId;
  try {
    if (!/^[0-9a-f-]{36}$/i.test(projectId)) { unavailable(404, 'Not found.'); return; }
    const settings = await getSiteAiSettings(projectId);
    if (!settings.enabled) { unavailable(404, 'Not found.'); return; }

    const owner = await getProjectOwnerAndHosts(projectId);
    if (!owner) { unavailable(404, 'Not found.'); return; }
    if (!originAllowed(req.headers.origin as string | undefined, req.headers.host, owner.customHosts)) {
      unavailable(403, 'This chatbot can only be used from its own website.'); return;
    }

    const forwarded = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
    if (!visitorWithinRate(`${projectId}:${forwarded}`)) { unavailable(429, 'You are sending messages too fast. Wait a moment and try again.'); return; }

    const cleaned = cleanVisitorMessages(req.body?.messages);
    if (!cleaned.ok) { unavailable(400, cleaned.error); return; }

    if ((await getAccountSuspension(owner.ownerId)).suspended) { unavailable(503, 'This chatbot is not available right now.'); return; }

    const model = findModelForApi(settings.modelCode);
    const ownerTier = await getUserTier(owner.ownerId);
    if (!model || (model.requiresPaidPlan && ownerTier === 'free') || !modelTierAllowed(ownerTier, model.minTier)) {
      console.error('[site-ai] model not allowed for owner', { projectId, model: settings.modelCode, ownerTier });
      unavailable(503, 'This chatbot is not available right now.'); return;
    }
    if (model.requestCap) {
      const cap = await checkModelRequestCap(owner.ownerId, model.code, model.requestCap);
      if (!cap.ok) { unavailable(503, 'This chatbot is not available right now.'); return; }
    }

    if (!(await takeDailyRequest(projectId, settings.dailyLimit))) {
      unavailable(429, 'This chatbot has reached its limit for today. Please come back tomorrow.'); return;
    }

    const charge = await chargeUserByApiKey(owner.ownerId, model.creditCost * 0.01);
    if (!charge.allowed) {
      console.error('[site-ai] owner wallet too low', { projectId });
      unavailable(503, 'This chatbot is not available right now.'); return;
    }

    const messages = cleaned.messages;
    const history: AgentTurn[] = messages.slice(0, -1).map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.text }));
    const prompt = buildSiteAiPrompt(settings.systemPrompt, messages[messages.length - 1].text);
    const result = await generateContent(prompt, model.provider, model.modelId, history, { userId: owner.ownerId, publicApi: true });
    await logUsage(owner.ownerId, model.provider, model.code, model.creditCost, projectId);
    res.json({ success: true, reply: result.text });
  } catch (error) {
    console.error('[site-ai] request failed:', error);
    unavailable(502, 'The chatbot could not answer right now. Please try again.');
  }
});

// --- Project Data API ------------------------------------------------------
// A project's site can save and read its own records without server code.
// Owner/editor routes (signed in) manage collections and rules; the public routes
// are closed by default and only work for collections the owner opened, from the
// site's own pages, with per-visitor limits and a spam trap.
const dataErr = (res: express.Response, error: unknown) => {
  if (error instanceof ProjectRoleError) { res.status(403).json({ success: false, error: error.message }); return; }
  return handleFsError(res, error);
};

app.get('/api/projects/:projectId/data', requireAuth, async (req: AuthedRequest, res) => {
  try { res.json({ success: true, collections: await listCollections(req.user!.id, req.params.projectId) }); } catch (e) { await dataErr(res, e); }
});

app.put('/api/projects/:projectId/data/:collection/rules', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const name = cleanCollectionName(req.params.collection);
    if (!name) { res.status(400).json({ success: false, error: 'Collection names use lowercase letters, numbers, - and _, starting with a letter.' }); return; }
    res.json({ success: true, rules: await saveRules(req.user!.id, req.params.projectId, name, req.body) });
  } catch (e) { await dataErr(res, e); }
});

app.get('/api/projects/:projectId/data/:collection', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const name = cleanCollectionName(req.params.collection);
    if (!name) { res.status(400).json({ success: false, error: 'Invalid collection name.' }); return; }
    res.json({ success: true, rows: await ownerListRows(req.user!.id, req.params.projectId, name, Math.min(200, Math.max(1, Number(req.query.limit) || 50)), typeof req.query.before === 'string' ? req.query.before : undefined) });
  } catch (e) { await dataErr(res, e); }
});

app.post('/api/projects/:projectId/data/:collection', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const name = cleanCollectionName(req.params.collection);
    const row = cleanRow(req.body);
    if (!name) { res.status(400).json({ success: false, error: 'Invalid collection name.' }); return; }
    if (!row.ok) { res.status(400).json({ success: false, error: row.error }); return; }
    const id = await ownerAddRow(req.user!.id, req.params.projectId, name, row.data);
    if (!id) { res.status(409).json({ success: false, error: 'This project has reached its record limit.' }); return; }
    res.status(201).json({ success: true, id });
  } catch (e) { await dataErr(res, e); }
});

app.delete('/api/projects/:projectId/data/rows/:rowId', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.rowId)) { res.status(400).json({ success: false, error: 'Invalid record id.' }); return; }
    await ownerDeleteRow(req.user!.id, req.params.projectId, req.params.rowId);
    res.json({ success: true });
  } catch (e) { await dataErr(res, e); }
});

// Public: gate shared by both public routes. Answers 404 for anything that is not open, so
// the endpoint never reveals which collections or projects exist.
async function publicDataGate(req: express.Request, res: express.Response, need: 'publicCreate' | 'publicRead') {
  const notFound = () => { res.status(404).json({ success: false, error: 'Not found.' }); return null; };
  const projectId = req.params.projectId;
  const collection = cleanCollectionName(req.params.collection);
  if (!collection || !/^[0-9a-f-]{36}$/i.test(projectId)) return notFound();
  const owner = await getProjectOwnerAndHosts(projectId);
  if (!owner) return notFound();
  // Browsers omit Origin on same-site GETs, but mark them Sec-Fetch-Site: same-origin.
  const origin = req.headers.origin as string | undefined;
  const sameSiteRead = need === 'publicRead' && !origin && req.headers['sec-fetch-site'] === 'same-origin';
  if (!sameSiteRead && !originAllowed(origin, req.headers.host, owner.customHosts)) {
    res.status(403).json({ success: false, error: 'This data can only be used from its own website.' }); return null;
  }
  const rules = await getRules(projectId, collection);
  if (!rules[need]) return notFound();
  if ((await getAccountSuspension(owner.ownerId)).suspended) { res.status(503).json({ success: false, error: 'Not available right now.' }); return null; }
  const ip = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
  const allowed = need === 'publicCreate'
    ? await visitorAllowed(`data-w:${projectId}:${ip}`, 10, 60)
    : await visitorAllowed(`data-r:${projectId}:${ip}`, 60, 60);
  if (!allowed) { res.status(429).json({ success: false, error: 'Too many requests. Wait a moment and try again.' }); return null; }
  return { projectId, collection };
}

app.post('/api/public/data/:projectId/:collection', async (req, res) => {
  try {
    const gate = await publicDataGate(req, res, 'publicCreate');
    if (!gate) return;
    const row = cleanRow(req.body);
    if (!row.ok) { res.status(400).json({ success: false, error: row.error }); return; }
    if (row.spam) { res.status(201).json({ success: true }); return; } // look successful to bots, store nothing
    const id = await addRow(gate.projectId, gate.collection, row.data);
    if (!id) { res.status(409).json({ success: false, error: 'This site cannot accept more records right now.' }); return; }
    res.status(201).json({ success: true });
  } catch (error) {
    console.error('[site-data] write failed:', error);
    res.status(502).json({ success: false, error: 'Could not save right now. Please try again.' });
  }
});

app.get('/api/public/data/:projectId/:collection', async (req, res) => {
  try {
    const gate = await publicDataGate(req, res, 'publicRead');
    if (!gate) return;
    const rows = await listRows(gate.projectId, gate.collection, cleanLimit(req.query.limit), typeof req.query.before === 'string' ? req.query.before : undefined);
    res.json({ success: true, rows });
  } catch (error) {
    console.error('[site-data] read failed:', error);
    res.status(502).json({ success: false, error: 'Could not load right now. Please try again.' });
  }
});
// --- Project servers (Pro): a Node API that sleeps when idle and wakes on request ----
// The owner turns it on in Site Settings. The site calls /api/public/server/<projectId>/<path>;
// KingxTech wakes the project's sandbox, forwards the request, and returns the answer with
// cookies and redirects removed. Rate-limited per visitor and per project.
const serverErr = (res: express.Response, error: unknown) => {
  if (error instanceof ProjectServerError) { res.status(error.status).json({ success: false, error: error.message, ...(error.logs ? { logs: error.logs } : {}) }); return; }
  return dataErr(res, error);
};

app.get('/api/projects/:projectId/server', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await assertProjectRole(req.user!.id, req.params.projectId, 'viewer');
    res.json({ success: true, settings: await getServerSettings(req.params.projectId), planAllowed: planAllowsServer(await getUserTier(req.user!.id)) });
  } catch (e) { await serverErr(res, e); }
});

app.put('/api/projects/:projectId/server', requireAuth, async (req: AuthedRequest, res) => {
  try { res.json({ success: true, settings: await saveServerSettings(req.user!.id, req.params.projectId, req.body) }); } catch (e) { await serverErr(res, e); }
});

// Wake the server now and report whether it came up (with the last log lines if it did not).
app.post('/api/projects/:projectId/server/start', requireAuth, rateLimit, async (req: AuthedRequest, res) => {
  try {
    await assertProjectRole(req.user!.id, req.params.projectId, 'owner');
    if (!planAllowsServer(await getUserTier(req.user!.id))) throw new ProjectServerError('Project servers are part of the Plus plan.', 402);
    await ensureServerRunning(req.user!.id, req.params.projectId);
    res.json({ success: true });
  } catch (e) { await serverErr(res, e); }
});

/** Friendly page for browsers when a project's server is out of its monthly allowance. Shows only the resume date. */
function pausedPage(until: Date): string {
  const date = until.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Server paused</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b10;color:#f2f2f7;font-family:system-ui,sans-serif;padding:24px}main{max-width:420px;text-align:center}h1{font-size:22px;margin:0 0 10px}p{color:#9a9aa8;line-height:1.55;margin:0}</style></head><body><main><h1>This server is paused</h1><p>It has used its allowance for this month and will be back on <strong style="color:#f2f2f7">${date}</strong>.</p></main></body></html>`;
}

app.all(
  /^\/api\/public\/server\/([0-9a-f-]{36})(\/.*)?$/i,
  express.raw({ type: (r) => !/json/i.test(String(r.headers['content-type'] || '')), limit: REQUEST_BODY_MAX }),
  async (req, res) => {
    const fail = (status: number, message: string) => res.status(status).json({ success: false, error: message });
    try {
      const projectId = String((req.params as any)[0]);
      const method = req.method.toUpperCase();
      if (!(ALLOWED_METHODS as readonly string[]).includes(method)) { fail(405, 'Method not allowed.'); return; }
      const path = cleanServerPath((req.params as any)[1] ?? '/');
      if (!path) { fail(400, 'Invalid path.'); return; }

      const gate = await publicServerBlocker(projectId);
      if ('error' in gate) { fail(gate.status, gate.error); return; }
      if ((await getAccountSuspension(gate.ownerId)).suspended) { fail(503, 'This server is not available right now.'); return; }

      const ip = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
      if (!(await visitorAllowed(`srv:${projectId}:${ip}`, 60, 60)) || !(await visitorAllowed(`srv-p:${projectId}`, 600, 60))) {
        fail(429, 'Too many requests. Wait a moment and try again.'); return;
      }

      let body: Buffer | undefined;
      if (Buffer.isBuffer(req.body)) body = req.body;
      else if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) body = Buffer.from(JSON.stringify(req.body));
      if (body && body.length > REQUEST_BODY_MAX) { fail(413, 'Request is too large (1 MB limit).'); return; }

      const forwardHeaders = buildForwardHeaders(req.headers, ip);
      const projectCookies = requestCookieHeader(req.headers.cookie, projectId);
      if (projectCookies) forwardHeaders.cookie = projectCookies;
      const out = await proxyToServer(gate.ownerId, projectId, {
        method, path, query: cleanQueryString(req.originalUrl), headers: forwardHeaders,
        body: method === 'GET' || method === 'HEAD' ? undefined : body,
      });
      recordHit(projectId, path, req.headers['user-agent'], out.status);
      res.status(out.status);
      for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v);
      const cookies = rewriteSetCookies(out.setCookies, projectId);
      if (cookies.length) res.setHeader('Set-Cookie', cookies);
      res.send(method === 'HEAD' ? undefined : out.body);
    } catch (error) {
      if (error instanceof ProjectServerError && error.code === 'allowance_reached') {
        // Out of allowance: visitors get a clear "paused until" page, not a raw error. Only the date is shown.
        const now = new Date();
        const until = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
        res.setHeader('Retry-After', String(Math.max(60, Math.floor((until.getTime() - now.getTime()) / 1000))));
        if (/text\/html/i.test(String(req.headers.accept || ''))) { res.status(429).type('html').send(pausedPage(until)); return; }
        res.status(429).json({ success: false, code: 'allowance_reached', error: error.message, pausedUntil: until.toISOString() }); return;
      }
      if (error instanceof ProjectServerError) {
        // Visitors never see logs; the owner finds them with the Start button in Site Settings.
        if (error.status >= 500) res.setHeader('Retry-After', '5');
        fail(error.status, error.status === 504 || error.status === 503 ? 'The server is waking up or busy. Please try again in a few seconds.' : error.message); return;
      }
      console.error('[project-server] request failed:', error);
      fail(502, 'The server could not answer right now. Please try again.');
    }
  },
);

// --- POST /api/ai/generate ---------------------------------------------
// Streams progress as Server-Sent Events: one "step" event per tool call
// as it happens (so the UI can show "Building…", "Running command…" live),
// then one final "done" event with the complete result.
app.post('/api/ai/generate', requireAuth, rateLimit, async (req: AuthedRequest, res) => {
  const requestStartedAt = Date.now();
  const { prompt: rawPrompt, sessionId, projectId } = req.body;
  const userId = req.user!.id;

  if (!sessionId) {
    res.status(400).json({ success: false, error: 'sessionId is required' });
    return;
  }
  if (!rawPrompt || typeof rawPrompt !== 'string') {
    res.status(400).json({ success: false, error: 'prompt is required' });
    return;
  }

  const parsedRequest = parseModelTag(rawPrompt);
  let { model, cleanPrompt, unknownTag } = parsedRequest;

  let activeProjectId: string | undefined;
  if (projectId) {
    try {
      const projectRole = await getProjectRole(userId, projectId);
      if (!projectRole) throw new ProjectAccessError('Project not found.');
      const aiAccess = authorizeProjectAi(projectRole, cleanPrompt.startsWith('PLANNING MODE:') ? 'plan' : 'build');
      if (!aiAccess.allowed) {
        res.status(aiAccess.status).json({ success: false, code: aiAccess.code, error: 'View-only members can use Kai in Plan mode only.' });
        return;
      }
      activeProjectId = projectId;
    } catch (error) {
      if (error instanceof ProjectAccessError) {
        res.status(404).json({
          success: false,
          error: 'Project not found or no longer belongs to this account. Re-open an existing project workspace.',
        });
        return;
      }
      await reportError(res, 500, 'Failed to validate project workspace', error, 'Project validation error:');
      return;
    }
  }

  // Abuse review: record pattern matches for admins. Fire-and-forget, never blocks the request.
  scanPromptInBackground(userId, activeProjectId, cleanPrompt);

  // Plan gate — free-plan users can only use the genuinely-free open-weights
  // models. Everything else (Gemini, Claude, GPT) needs a paid plan, since
  // it either costs KingxTech real money or is a premium third-party model.
  const usageTier = await getUserTier(userId);
  if (!parsedRequest.explicitTag) {
    model = resolveDefaultModelForTier(usageTier, REGISTRY);
    if (usageTier !== 'free') {
      // Model Router (Console → AI Lab). Any failure here keeps the safe default above.
      try {
        const enforced = env.AI_USAGE_MODE === 'enforce';
        const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(userId);
        const preference = normalizePreference(authUser?.user?.user_metadata?.model_router_preference);
        const fraction = enforced && preference !== 'free'
          ? usageFraction(await getAiUsageState(userId), PLAN_LIMITS[usageTier], Date.now())
          : 0;
        model = resolveRoutedModel({ tier: usageTier, preference, usageFraction: fraction, enforced, models: REGISTRY });
      } catch (routerError) {
        console.error('Model router fell back to the default model:', routerError);
      }
    }
  }
  if (model.minTier === 'pro_plus' && usageTier !== 'free' && !modelTierAllowed(usageTier, model.minTier)) {
    res.status(403).json({ success: false, code: 'model_requires_pro_plus', error: `${model.label} requires Prime. Upgrade your plan to use this model.` }); return;
  }
  if (model.requiresPaidPlan && usageTier === 'free') {
    res.status(402).json({ success: false, error: `${model.label} needs a paid plan. Try the free tier instead — no tag needed, or use :Q-qwen/ or :Q-llama/.` }); return;
  }

  // Per-model request cap (e.g. Gemini Flash: 5/month) — checked before the
  // shared credit pool, since this exists specifically to bound models that
  // cost KingxTech real money per call, independent of remaining credits.
  if (model.requestCap) {
    try {
      const capCheck = await checkModelRequestCap(userId, model.code, model.requestCap);
      if (!capCheck.ok) {
        res.status(402).json({
          success: false,
          error: `${model.label} is limited to ${model.requestCap} messages/month (you've used ${capCheck.used}). Try the free Qwen3 Coder model (no tag needed) instead.`,
        });
        return;
      }
    } catch (error) {
      await reportError(res, 500, 'Failed to check model usage limit', error, 'Request cap check error:');
      return;
    }
  }

  // Free models keep working after a paid plan reaches its limit, and add nothing once past it.
  const freeModel = model.minTier === 'free';
  let pastLimit = false;
  // One message may use what is left of the plan window, and never less than the plan's per-run amount.
  let runCapUsd = usageTier === 'free' ? 0 : PLAN_LIMITS[usageTier].maxRunCostUsd;
  if (env.AI_USAGE_MODE === 'enforce' && usageTier !== 'free') {
    try {
      const limits=PLAN_LIMITS[usageTier],state=await getAiUsageState(userId),now=Date.now();
      const ss=state.sessionStart?new Date(state.sessionStart).getTime():now,ws=state.weekStart?new Date(state.weekStart).getTime():now;
      const se=!state.sessionStart||ss+limits.sessionHours*3600000<=now,we=!state.weekStart||ws+limits.weekDays*86400000<=now;
      const sessionSpent=se?0:state.sessionSpentUsd,weekSpent=we?0:state.weekSpentUsd;
      const sessionReset=new Date(se?now+limits.sessionHours*3600000:ss+limits.sessionHours*3600000).toISOString();
      const weekReset=new Date(we?now+limits.weekDays*86400000:ws+limits.weekDays*86400000).toISOString();
      if(usageBudgetReached(sessionSpent,limits.sessionBudgetUsd)){
        if(!freeModel){const limit=usageLimitResponse('session',clampPercent(sessionSpent,limits.sessionBudgetUsd),sessionReset);res.status(429).json({...limit,error:limit.message+' Free models still work: pick one in the model list.'});return}
        pastLimit=true;
      }
      if(usageBudgetReached(weekSpent,limits.weekBudgetUsd)){
        if(!freeModel){const limit=usageLimitResponse('week',clampPercent(weekSpent,limits.weekBudgetUsd),weekReset);res.status(429).json({...limit,error:limit.message+' Free models still work: pick one in the model list.'});return}
        pastLimit=true;
      }
      runCapUsd=Math.max(limits.maxRunCostUsd,Math.min(limits.sessionBudgetUsd-sessionSpent,limits.weekBudgetUsd-weekSpent));
    }catch(error){await reportError(res,500,'Failed to check usage limit',error,'AI usage pre-check error:');return}
  }

  // Credit gate happens BEFORE we switch to streaming mode, so failures here
  // are still plain JSON responses with normal status codes.
  //
  // Direct API key usage (req.authMethod === 'api_key') is billed differently
  // from the in-app Kai chat: it charges the wallet directly in real
  // dollars via chargeUserByApiKey, logged in usage_log (Console → AI Lab →
  // "API key usage") — completely separate from the free monthly credit pool
  // a logged-in session draws from. USD_PER_CREDIT keeps the two systems
  // priced consistently: a model costing N credits costs N * $0.01 via API key.
  const USD_PER_CREDIT = 0.01;
  let credit;
  try {
    if (req.authMethod === 'api_key') {
      const charge = await chargeUserByApiKey(userId, model.creditCost * USD_PER_CREDIT);
      if (!charge.allowed) {
        res.status(402).json({ success: false, error: `Insufficient wallet balance — need $${(model.creditCost * USD_PER_CREDIT).toFixed(2)}, have $${charge.balance.toFixed(2)}.` });
        return;
      }
      credit = { ok: true, remaining: 0 }; // not meaningful for API-key billing; kept for shared code below
    } else if (shouldEnforcePaidUsage(env.AI_USAGE_MODE, usageTier)) {
      credit = { ok: true, remaining: 0 };
    } else {
      credit = await consumeCredits(userId, model.creditCost);
    }
  } catch (error) {
    await reportError(res, 500, 'Failed to check credits', error, 'Credit check error:');
    return;
  }
  if (!credit.ok) {
    res.status(402).json({
      success: false,
      error: `You've used your 300 free credits for this month. They reset next month, or premium billing is coming soon.`,
      ...(shouldEnforcePaidUsage(env.AI_USAGE_MODE, usageTier) ? {} : { creditsRemaining: credit.remaining }),
    });
    return;
  }

  // Concurrency guard: spend is recorded after a run, so parallel runs could each pass the
  // cap check above. Paid users in enforce mode may have a couple going at once, not ten.
  let aiRunSlot: string | null = null;
  if (!freeModel && req.authMethod !== 'api_key' && shouldEnforcePaidUsage(env.AI_USAGE_MODE, usageTier)) {
    try {
      const planLimits = PLAN_LIMITS[usageTier as 'pro' | 'pro_plus'];
      aiRunSlot = await acquireAiRunSlot(userId, { reservedUsd: planLimits.maxRunCostUsd, sessionHours: planLimits.sessionHours, weekDays: planLimits.weekDays, tier: usageTier });
    } catch (error) {
      await reportError(res, 500, 'Failed to check running requests', error, 'AI run slot error:');
      return;
    }
    if (!aiRunSlot) {
      res.status(429).json({ success: false, code: 'too_many_runs', error: 'You already have 2 Kai runs going. Wait for one to finish, then try again.' });
      return;
    }
  }

  // From here on, everything streams as SSE.
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const sendEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const turnId = crypto.randomUUID();
  const usageTotals = { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheCreationInputTokens: 0 };
  let usageSeen = false;
  let finalAiText = '';
  const run = { stopped: false };
  const doneSteps: ToolStep[] = [];
  let turnSaved = false;
  const onProviderUsage = (usage: {inputTokens:number;outputTokens:number;cachedInputTokens:number;cacheCreationInputTokens?:number}) => {
    usageSeen=true; usageTotals.inputTokens+=usage.inputTokens; usageTotals.outputTokens+=usage.outputTokens; usageTotals.cachedInputTokens+=usage.cachedInputTokens; usageTotals.cacheCreationInputTokens+=usage.cacheCreationInputTokens??0;
    if(run.stopped)return false;
    if(!shouldEnforcePaidUsage(env.AI_USAGE_MODE,usageTier)||usageTier==='free')return;
    return computeCostUsd(model.code,usageTotals)<=runCapUsd;
  };
  try {
    sendEvent({ type: 'status', label: 'Loading conversation context…' });
    const history = await getHistoryFromDb(userId, sessionId);

    // Sentry span around the actual agent turn — records exactly the
    // metric (history payload size) that would have surfaced the unbounded
    // history growth bug: if this climbs unbounded across a long session,
    // it shows up here as a real, visible trend instead of a mystery.
    const historyChars = history.reduce((sum, t) => sum + t.text.length, 0);
    const isPlanningMode = cleanPrompt.startsWith('PLANNING MODE:');
    sendEvent({ type: 'status', label: isPlanningMode ? 'Preparing your implementation plan…' : 'Planning the next action…' });
    const aiResponse = await Sentry.startSpan(
      {
        name: 'agent.generate',
        op: 'ai.agent',
        attributes: {
          'agent.model_provider': model.provider,
          'agent.model_code': model.code,
          'agent.history_messages': history.length,
          'agent.history_chars': historyChars,
        },
      },
      () =>
        raceTimeLimit(
          generateContent(
            cleanPrompt,
            model.provider,
            model.modelId,
            history,
            { userId, projectId: activeProjectId, turnId, readOnly: isPlanningMode, run, maxToolSteps: usageTier === 'free' ? AGENT_MAX_TOOL_STEPS : AGENT_MAX_TOOL_STEPS_PAID },
            (step) => { if (run.stopped) return; doneSteps.push(step); sendEvent({ type: 'step', step }); },
            onProviderUsage
          ),
          RUN_HARD_LIMIT_MS - (Date.now() - requestStartedAt),
          () => {
            run.stopped = true;
            return { text: buildAgentTimeoutSummary(doneSteps), steps: [...doneSteps], inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 };
          }
        )
    );

    finalAiText = aiResponse.text;
    sendEvent({ type: 'status', label: isPlanningMode ? 'Writing the final plan…' : 'Finalizing changes…' });
    await touchSession(userId, sessionId, activeProjectId, cleanPrompt);
    await saveMessageToDb(userId, sessionId, { role: 'user', text: cleanPrompt });
    const unfinished = isUnfinishedReply(aiResponse.text);
    await saveMessageToDb(userId, sessionId, { role: 'model', text: unfinished ? withProgressNote(aiResponse.text, aiResponse.steps) : aiResponse.text });
    turnSaved = true;
    if (req.authMethod !== 'api_key') {
      await logUsage(userId, model.provider, model.code, model.creditCost, activeProjectId);
    }

    const changes = activeProjectId ? await getTurnChanges(userId, activeProjectId, turnId) : [];

    let output = aiResponse.text;
    if (unknownTag) {
      output = `(Didn't recognize model tag "${unknownTag}" — used ${model.label} instead.)\n\n${output}`;
    }

    sendEvent({
      type: 'done',
      output,
      steps: aiResponse.steps,
      projectProposal: projectProposalFrom(aiResponse.steps),
      model: { label: model.label, tier: model.tier, creditCost: model.creditCost, tag: tagForModel(model) },
      creditsRemaining: credit.remaining,
      turnId,
      changes,
      unfinished,
    });
  } catch (error: any) {
    console.error('Agent Error:', error, 'user:', userId);
    Sentry.captureException(error, { tags: { route: 'api.ai.generate', model_code: model.code } });
    const failure = formatAgentError(error);
    // Keep the request and the work done, so "Continue" has something to carry on from.
    if (!turnSaved) {
      try {
        await touchSession(userId, sessionId, activeProjectId, cleanPrompt);
        await saveMessageToDb(userId, sessionId, { role: 'user', text: cleanPrompt });
        await saveMessageToDb(userId, sessionId, { role: 'model', text: withProgressNote(failure, doneSteps) });
      } catch (saveError) {
        console.error('[agent] Could not save the unfinished turn:', saveError);
      }
    }
    sendEvent({
      type: 'error',
      error: failure,
    });
  } finally {
    if(req.authMethod!=='api_key'){
      try{
        const estimated=!usageSeen||(usageTotals.inputTokens+usageTotals.outputTokens===0);
        if(estimated){usageTotals.inputTokens=Math.max(1,Math.ceil(cleanPrompt.length/2));usageTotals.outputTokens=model.minTier==='free'?Math.ceil(finalAiText.length/2):Math.max(512,Math.ceil(finalAiText.length/2));usageTotals.cachedInputTokens=0;usageTotals.cacheCreationInputTokens=0;}
        // The Free plan has its own message credits, so free models add nothing to its dollar windows.
        const costUsd=pastLimit||(usageTier==='free'&&freeModel)?0:computeCostUsd(model.code,usageTotals),limits=usageTier==='free'?{sessionHours:5,weekDays:7}:PLAN_LIMITS[usageTier];
        await recordAiUsage({userId,projectId:activeProjectId,source:activeProjectId?'agent':'chat',provider:model.provider,modelCode:model.code,inputTokens:usageTotals.inputTokens,outputTokens:usageTotals.outputTokens,cachedInputTokens:usageTotals.cachedInputTokens,cacheCreationInputTokens:usageTotals.cacheCreationInputTokens,costUsd,tier:usageTier,estimated,sessionHours:limits.sessionHours,weekDays:limits.weekDays});
      }catch(ledgerError){console.error('[ai-usage-ledger] Failed to record usage; request response is preserved:',ledgerError)}
    }
    // Release only after the spend is recorded, so the next run sees it.
    if(aiRunSlot)await releaseAiRunSlot(aiRunSlot);
    // Cloud Run can scale an instance down between requests, and Sentry
    // sends events asynchronously in the background — without an explicit
    // flush here, a scaled-down instance can silently drop events that
    // never finished sending. 2s cap so a slow network never hangs the
    // response.
    await Sentry.flush(2000).catch(() => {});
    res.end();
  }
});

// --- Models / credits / usage ----------------------------------------------

app.get('/api/ai/models', requireAuth, (_req, res) => {
  res.json({ success: true, models: listModelsForClient() });
});

// --- Billing: Paystack checkout initialization -----------------------------
// The webhook that actually credits the payment (and flips is_pro_member)
// already exists as a Supabase Edge Function — see
// supabase/functions/billing-webhook/index.ts. This route only starts a
// transaction with real user_id metadata attached, because Paystack initialization attaches explicit user metadata.
app.post('/api/billing/paystack/initialize', requireAuth, async (req: AuthedRequest, res) => {
  const email = req.user!.email;
  if (!email) {
    res.status(400).json({ success: false, error: 'Your account has no email on file.' });
    return;
  }
  try {
    const { authorization_url } = await initializePaystackTransaction(req.user!.id, email);
    res.json({ success: true, authorization_url });
  } catch (error: any) {
    await reportError(res, 502, error.message || 'Failed to start checkout', error, 'Paystack initialize error:');
  }
});

// Safety net for the Paystack webhook: when the buyer returns from checkout, confirm their own
// payment(s) directly with Paystack so the plan or balance does not depend on webhook delivery.
app.post('/api/billing/paystack/confirm', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const reference = req.body?.reference;
    if (reference !== undefined && reference !== null && reference !== '') {
      if (!isValidReference(reference)) {
        res.status(400).json({ success: false, error: 'Invalid payment reference.' });
        return;
      }
      const status = await confirmPaystackPayment(req.user!.id, reference);
      res.json({ success: true, status });
      return;
    }
    const result = await confirmRecentPayments(req.user!.id);
    res.json({ success: true, ...result });
  } catch (error: any) {
    await reportError(res, 502, 'Could not confirm the payment yet. It will update shortly.', error, 'Paystack confirm error:');
  }
});

app.post('/api/billing/paystack/topup', requireAuth, async (req: AuthedRequest, res) => {
  const email = req.user!.email;
  const amountUsd = Number(req.body?.amountUsd);
  if (!email) {
    res.status(400).json({ success: false, error: 'Your account has no email on file.' });
    return;
  }
  if (!Number.isFinite(amountUsd) || amountUsd < 5 || amountUsd > 500) {
    res.status(400).json({ success: false, error: 'Choose a top-up amount between $5 and $500.' });
    return;
  }
  try {
    const { authorization_url } = await initializePaystackTransaction(req.user!.id, email, {
      purpose: 'credit_topup',
      amountUsd,
    });
    res.json({ success: true, authorization_url });
  } catch (error: any) {
    await reportError(res, 502, error.message || 'Failed to start checkout', error, 'Paystack top-up error:');
  }
});

app.post('/api/billing/convert-to-credits', requireAuth, async (req: AuthedRequest, res) => {
  const usdAmount = Number(req.body?.usdAmount);
  if (!Number.isFinite(usdAmount) || usdAmount <= 0) {
    res.status(400).json({ success: false, error: 'usdAmount must be a positive number.' });
    return;
  }
  try {
    const result = await convertWalletToCredits(req.user!.id, usdAmount);
    if (!result.ok) {
      res.status(402).json({ success: false, error: `Insufficient wallet balance — need $${usdAmount.toFixed(2)}.` });
      return;
    }
    res.json({ success: true, walletBalance: result.walletBalance, purchasedCredits: result.purchasedCredits });
  } catch (error) {
    await reportError(res, 500, 'Failed to convert wallet balance to credits', error, 'Convert-to-credits error:');
  }
});

app.get('/api/ai/credits', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const credits = await getCreditsRemaining(req.user!.id);
    res.json({ success: true, ...credits });
  } catch (error) {
    await reportError(res, 500, 'Failed to fetch credits', error, 'Credits fetch error:');
  }
});

app.get('/api/ai/usage', requireAuth, async (req: AuthedRequest, res) => {
 try{
  const userId=req.user!.id,tier=await getUserTier(userId),state=await getAiUsageState(userId),now=Date.now(),enforced=shouldEnforcePaidUsage(env.AI_USAGE_MODE,tier);
  if(tier==='free'){
   const credits=await getCreditsRemaining(userId),percent=clampPercent(300-Math.min(300,credits.remaining),300);
   const d=new Date(),reset=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)).toISOString();
   res.json({tier,sessionPercent:percent,sessionResetsAt:reset,weekPercent:percent,weekResetsAt:reset,enforced:false});return;
  }
  const limits=PLAN_LIMITS[tier],ss=state.sessionStart?new Date(state.sessionStart).getTime():now,ws=state.weekStart?new Date(state.weekStart).getTime():now;
  const se=!state.sessionStart||ss+limits.sessionHours*3600000<=now,we=!state.weekStart||ws+limits.weekDays*86400000<=now;
  res.json({tier,sessionPercent:clampPercent(se?0:state.sessionSpentUsd,limits.sessionBudgetUsd),sessionResetsAt:new Date(se?now+limits.sessionHours*3600000:ss+limits.sessionHours*3600000).toISOString(),weekPercent:clampPercent(we?0:state.weekSpentUsd,limits.weekBudgetUsd),weekResetsAt:new Date(we?now+limits.weekDays*86400000:ws+limits.weekDays*86400000).toISOString(),enforced});
 }catch(error){await reportError(res,500,'Failed to fetch usage meter',error,'Usage meter error:')}
});

// --- Turn accept/reject + per-file undo ------------------------------------

app.post('/api/projects/:projectId/turns/:turnId/reject', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await revertTurn(req.user!.id, req.params.projectId, req.params.turnId);
    res.json({ success: true });
  } catch (error) {
    await handleFsError(res, error);
  }
});

app.post('/api/projects/:projectId/file/revert', requireAuth, async (req: AuthedRequest, res) => {
  const filePath = req.query.path as string | undefined;
  if (!filePath) {
    res.status(400).json({ success: false, error: 'path query param is required' });
    return;
  }
  try {
    await revertFileToPreviousVersion(req.user!.id, req.params.projectId, filePath);
    res.json({ success: true });
  } catch (error) {
    await handleFsError(res, error);
  }
});

// --- Project environment variables ---------------------------------------
app.get('/api/projects/:projectId/env', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const vars = await listProjectEnvVars(req.user!.id, req.params.projectId);
    res.json({ success: true, vars });
  } catch (error) {
    await handleFsError(res, error);
  }
});

app.put('/api/projects/:projectId/env', requireAuth, async (req: AuthedRequest, res) => {
  const key = typeof req.body?.key === 'string' ? req.body.key.trim().toUpperCase() : '';
  const value = typeof req.body?.value === 'string' ? req.body.value : '';
  const isPublic = req.body?.isPublic === true;
  if (!/^[A-Z_][A-Z0-9_]{0,127}$/.test(key)) {
    res.status(400).json({ success: false, error: 'Environment variable keys may contain only letters, numbers, and underscores, and must start with a letter or underscore.' });
    return;
  }
  if (value.length > 64 * 1024) {
    res.status(400).json({ success: false, error: 'Environment variable value is too large (maximum 64 KB).' });
    return;
  }
  try {
    await upsertProjectEnvVar(req.user!.id, req.params.projectId, key, value, isPublic);
    res.json({ success: true });
  } catch (error) {
    await handleFsError(res, error);
  }
});

app.delete('/api/projects/:projectId/env/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await deleteProjectEnvVar(req.user!.id, req.params.projectId, req.params.id);
    res.json({ success: true });
  } catch (error) {
    await handleFsError(res, error);
  }
});

// --- Per-project PWA settings --------------------------------------------

app.get('/api/projects/:projectId/pwa', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await assertProjectOwnership(req.user!.id, req.params.projectId);
    const config = await getProjectPwaConfig(req.params.projectId);
    const ownerId = config?.pwaIconPath ? await getProjectOwnerId(req.params.projectId) : null;
    const plan = ownerId ? await getUserPlan(ownerId) : undefined;
    res.json({
      success: true,
      pwa: config ? {
        enabled: config.enabled,
        customIconUrl: await getProjectPwaIconPublicUrl(req.params.projectId, config, ownerId, plan),
      } : { enabled: false, customIconUrl: null },
    });
  } catch (error) {
    await handleFsError(res, error);
  }
});

app.put('/api/projects/:projectId/pwa', requireAuth, async (req: AuthedRequest, res) => {
  const enabled = req.body?.enabled;
  if (typeof enabled !== 'boolean') {
    res.status(400).json({ success: false, error: 'enabled must be a boolean.' });
    return;
  }
  try {
    await setProjectPwaEnabled(req.user!.id, req.params.projectId, enabled);
    res.json({ success: true, enabled });
  } catch (error) {
    await handleFsError(res, error);
  }
});

app.post('/api/projects/:projectId/pwa/icon', requireAuth, express.raw({ type: '*/*', limit: '2mb' }), async (req: AuthedRequest, res) => {
  try {
    const plan = await getUserPlan(req.user!.id);
    if (plan !== 'paid') {
      throw new PwaIconError(403, 'Custom PWA icons require the Plus plan.');
    }
    if (req.headers['content-type']?.split(';')[0].toLowerCase() !== 'image/png') {
      throw new PwaIconError(415, 'Icon must be uploaded as a PNG image. SVG and all other file types are not supported.');
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new PwaIconError(400, 'Choose a PNG icon file to upload.');
    }
    const result = await uploadProjectPwaIcon(req.user!.id, req.params.projectId, req.body);
    res.json({ success: true, customIconUrl: result.publicUrl });
  } catch (error) {
    if (error instanceof PwaIconError) {
      res.status(error.status).json({
        success: false,
        error: error.message,
        ...(error.status === 403 ? { requiresPro: true } : {}),
      });
      return;
    }
    await handleFsError(res, error);
  }
});

app.delete('/api/projects/:projectId/pwa/icon', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await removeProjectPwaIcon(req.user!.id, req.params.projectId);
    res.json({ success: true, customIconUrl: null });
  } catch (error) {
    await handleFsError(res, error);
  }
});

// --- Publish (permanent hosted URL) ----------------------------------------

app.post('/api/projects/:projectId/publish', requireAuth, async (req: AuthedRequest, res) => {
  const projectId = req.params.projectId;
  // Remember the state before publishing so a failed build never leaves a project
  // looking "published" with nothing behind the link.
  let previous: { slug: string | null; published_at: string | null } | null = null;
  try {
    const { data } = await supabaseAdmin.from('projects').select('slug, published_at').eq('id', projectId).maybeSingle();
    previous = data ? { slug: data.slug ?? null, published_at: data.published_at ?? null } : null;
  } catch { /* best effort */ }
  let slug: string | null = null;
  try {
    slug = await publishProject(req.user!.id, projectId);
    await buildProjectForPublish(req.user!.id, projectId);
    scanPublishedProjectInBackground(req.user!.id, projectId);
    await snapshotAfterPublish(projectId); // restore point of exactly what went live (best effort)
    // KingxTech's canonical published URL is path-based on the public site host.
    // Keep /site/:slug/ as a legacy backend route, but never advertise the Vercel
    // function URL to users as the published address.
    await ensureSiteSubdomain(slug); // gives <slug>.site.kingxtech.name.ng its own certificate
    const url = publishedSiteUrl(slug, env.SITE_SUBDOMAINS);
    res.json({ success: true, slug, url });
  } catch (error) {
    if (slug && previous) {
      try {
        await supabaseAdmin.from('projects')
          .update(previous.published_at ? { published_at: previous.published_at } : { slug: null, published_at: null })
          .eq('id', projectId);
      } catch { /* best effort */ }
    }
    const status = error instanceof ProjectAccessError ? 403 : 500;
    const message = error instanceof Error && error.message ? error.message : String(error || 'Publish failed.');
    await reportError(res, status, message, error, 'Publish error:');
  }
});

// --- Chat sessions -----------------------------------------------------

app.get('/api/ai/sessions', requireAuth, async (req: AuthedRequest, res) => {
  const projectId = req.query.projectId as string | undefined;
  try {
    const sessions = await listSessions(req.user!.id, projectId);
    res.json({ success: true, sessions });
  } catch (error) {
    await reportError(res, 500, 'Failed to fetch sessions', error, 'Sessions fetch error:');
  }
});

app.delete('/api/ai/sessions/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await deleteSession(req.user!.id, req.params.id);
    await deleteSessionHistory(req.user!.id, req.params.id);
    res.json({ success: true });
  } catch (error) {
    await reportError(res, 500, 'Failed to delete session', error, 'Session delete error:');
  }
});

app.get('/api/ai/history', requireAuth, async (req: AuthedRequest, res) => {
  const sessionId = req.query.sessionId as string | undefined;
  const userId = req.user!.id;
  if (!sessionId) {
    res.status(400).json({ success: false, error: 'sessionId is required' });
    return;
  }
  try {
    const history = await getHistoryFromDb(userId, sessionId);
    const messages = history.map((turn) => {
      const { text, unfinished } = splitProgressNote(turn.text);
      return { role: turn.role === 'model' ? 'system' : 'user', text, unfinished, createdAt: turn.createdAt };
    });
    res.json({ success: true, messages });
  } catch (error) {
    await reportError(res, 500, 'Failed to fetch history', error, `History fetch error (user: ${userId}):`);
  }
});

app.delete('/api/ai/history', requireAuth, async (req: AuthedRequest, res) => {
  const sessionId = req.query.sessionId as string | undefined;
  const userId = req.user!.id;
  if (!sessionId) {
    res.status(400).json({ success: false, error: 'sessionId is required' });
    return;
  }
  try {
    await deleteSessionHistory(userId, sessionId);
    res.json({ success: true });
  } catch (error) {
    await reportError(res, 500, 'Failed to clear history', error, `History delete error (user: ${userId}):`);
  }
});

// --- SecureCheck ----------------------------------------------------------
app.post('/api/projects/:projectId/security-check', requireAuth, async (req: AuthedRequest, res) => {
  let secureTier: 'free'|'pro'|'pro_plus' = 'free';
  let secureCheckStarted = false;
  let secureUsage: Awaited<ReturnType<typeof runSecurityCheck>>['usage'] | null = null;
  try {
    await assertProjectOwnership(req.user!.id, req.params.projectId);
    secureTier = await getUserTier(req.user!.id);
    if (secureTier === 'free') {
      res.status(402).json({ success: false, error: 'SecureCheck requires the Plus plan.', requiresPro: true });
      return;
    }
    if (shouldEnforcePaidUsage(env.AI_USAGE_MODE,secureTier)) {
      const limits=PLAN_LIMITS[secureTier],state=await getAiUsageState(req.user!.id),now=Date.now();
      const ss=state.sessionStart?new Date(state.sessionStart).getTime():now,ws=state.weekStart?new Date(state.weekStart).getTime():now;
      const se=!state.sessionStart||ss+limits.sessionHours*3600000<=now,we=!state.weekStart||ws+limits.weekDays*86400000<=now;
      const sessionSpent=se?0:state.sessionSpentUsd,weekSpent=we?0:state.weekSpentUsd;
      if(sessionSpent>=limits.sessionBudgetUsd){const reset=new Date(se?now+limits.sessionHours*3600000:ss+limits.sessionHours*3600000).toISOString();res.status(429).json(usageLimitResponse('session',clampPercent(sessionSpent,limits.sessionBudgetUsd),reset));return}
      if(weekSpent>=limits.weekBudgetUsd){const reset=new Date(we?now+limits.weekDays*86400000:ws+limits.weekDays*86400000).toISOString();res.status(429).json(usageLimitResponse('week',clampPercent(weekSpent,limits.weekBudgetUsd),reset));return}
    }
    const credit = shouldEnforcePaidUsage(env.AI_USAGE_MODE,secureTier) ? {ok:true,remaining:0} : await consumeCredits(req.user!.id, SECURITY_CHECK_CREDIT_COST);
    if (!credit.ok) {
      res.status(402).json({ success: false, error: 'SecureCheck usage limit reached.', requiresCredits: true });
      return;
    }
    secureCheckStarted = true;
    const { usage, ...result } = await runSecurityCheck(req.user!.id, req.params.projectId);
    secureUsage = usage;
    await logUsage(req.user!.id, 'security', 'securecheck', SECURITY_CHECK_CREDIT_COST, req.params.projectId);
    res.json({ success: true, ...result, ...(shouldEnforcePaidUsage(env.AI_USAGE_MODE,secureTier)?{}:{creditsRemaining:credit.remaining}) });
  } catch (error) {
    await reportError(res, 500, 'SecureCheck failed to run', error, 'SecureCheck error:');
  } finally {
    if(secureCheckStarted && secureUsage){
      try{
        const limits=secureTier==='free'?{sessionHours:5,weekDays:7}:PLAN_LIMITS[secureTier];
        const costUsd=computeCostUsd(secureUsage.modelCode,secureUsage);
        await recordAiUsage({userId:req.user!.id,projectId:req.params.projectId,source:'securecheck',provider:secureUsage.provider,modelCode:secureUsage.modelCode,inputTokens:secureUsage.inputTokens,outputTokens:secureUsage.outputTokens,cachedInputTokens:secureUsage.cachedInputTokens,cacheCreationInputTokens:secureUsage.cacheCreationInputTokens,costUsd,tier:secureTier,estimated:secureUsage.estimated,sessionHours:limits.sessionHours,weekDays:limits.weekDays});
      }catch(ledgerError){console.error('[ai-usage-ledger] SecureCheck ledger write failed:',ledgerError)}
    }
  }
});

// --- GitHub integration -------------------------------------------------
app.get('/api/github/status', requireAuth, async (req: AuthedRequest, res) => {
  try {
    res.json({ success: true, connected: await hasGithubToken(req.user!.id) });
  } catch (error) {
    await reportError(res, 500, 'Failed to check GitHub connection', error, 'GitHub status error:');
  }
});

app.post('/api/github/token', requireAuth, async (req: AuthedRequest, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token) {
    res.status(400).json({ success: false, error: 'GitHub token is required.' });
    return;
  }
  try {
    await saveGithubToken(req.user!.id, token);
    res.json({ success: true });
  } catch (error) {
    const message = String((error as Error)?.message ?? error);
    if (message.toLowerCase().includes('github token is invalid or expired')) {
      res.status(400).json({ success: false, error: message });
      return;
    }
    await reportError(res, 500, 'Failed to save GitHub token', error, 'GitHub token save error:');
  }
});

app.delete('/api/github/token', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await deleteGithubToken(req.user!.id);
    res.json({ success: true });
  } catch (error) {
    await reportError(res, 500, 'Failed to remove GitHub token', error, 'GitHub token delete error:');
  }
});

app.get('/api/github/repos', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const repos = await listGithubRepos(req.user!.id);
    res.json({ success: true, repos });
  } catch (error) {
    await reportError(res, 502, 'Failed to list GitHub repositories', error, 'GitHub repos error:');
  }
});

app.get('/api/projects/:projectId/github/link', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const link = await getProjectGithubLink(req.user!.id, req.params.projectId);
    res.json({ success: true, link });
  } catch (error) {
    await handleFsError(res, error);
  }
});

app.post('/api/projects/:projectId/github/link', requireAuth, async (req: AuthedRequest, res) => {
  const repoFullName = typeof req.body?.repoFullName === 'string' ? req.body.repoFullName.trim() : '';
  const branch = typeof req.body?.branch === 'string' ? req.body.branch.trim() : '';
  if (!repoFullName || !branch) {
    res.status(400).json({ success: false, error: 'repoFullName and branch are required.' });
    return;
  }
  try {
    await linkProjectToRepo(req.user!.id, req.params.projectId, repoFullName, branch);
    res.json({ success: true });
  } catch (error) {
    await handleFsError(res, error);
  }
});

app.post('/api/projects/:projectId/github/push', requireAuth, async (req: AuthedRequest, res) => {
  const commitMessage = typeof req.body?.commitMessage === 'string' && req.body.commitMessage.trim()
    ? req.body.commitMessage.trim()
    : 'Update project from KingxTech';
  try {
    const result = await pushProjectToGithub(req.user!.id, req.params.projectId, commitMessage);
    res.json({ success: true, ...result });
  } catch (error) {
    await reportError(res, 502, 'Failed to push project to GitHub', error, 'GitHub push error:');
  }
});

app.post('/api/projects/:projectId/github/import', requireAuth, async (req: AuthedRequest, res) => {
  const repoFullName = typeof req.body?.repoFullName === 'string' ? req.body.repoFullName.trim() : '';
  const branch = typeof req.body?.branch === 'string' ? req.body.branch.trim() : '';
  if (!repoFullName || !branch) {
    res.status(400).json({ success: false, error: 'repoFullName and branch are required.' });
    return;
  }
  try {
    const result = await importRepoIntoProject(req.user!.id, req.params.projectId, repoFullName, branch);
    res.json({ success: true, ...result });
  } catch (error) {
    await reportError(res, 502, 'Failed to import GitHub repository', error, 'GitHub import error:');
  }
});

// --- Project file explorer -----------------------------------------------

app.get('/api/projects/:projectId/files', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const files = await listProjectFiles(req.user!.id, req.params.projectId);
    res.json({ success: true, files });
  } catch (error) {
    await handleFsError(res, error);
  }
});

app.get('/api/projects/:projectId/file', requireAuth, async (req: AuthedRequest, res) => {
  const filePath = req.query.path as string | undefined;
  if (!filePath) {
    res.status(400).json({ success: false, error: 'path query param is required' });
    return;
  }
  try {
    const file = await readProjectFile(req.user!.id, req.params.projectId, filePath);
    res.json({ success: true, file });
  } catch (error) {
    await handleFsError(res, error);
  }
});

app.put('/api/projects/:projectId/file', requireAuth, async (req: AuthedRequest, res) => {
  const filePath = req.query.path as string | undefined;
  const { content } = req.body;
  if (!filePath) {
    res.status(400).json({ success: false, error: 'path query param is required' });
    return;
  }
  if (typeof content !== 'string') {
    res.status(400).json({ success: false, error: 'content (string) is required in the body' });
    return;
  }
  try {
    await writeProjectFile(req.user!.id, req.params.projectId, filePath, content);
    res.json({ success: true });
  } catch (error) {
    await handleFsError(res, error);
  }
});

app.post('/api/projects/:projectId/folder', requireAuth, async (req: AuthedRequest, res) => {
  const { path: folderPath } = req.body;
  if (!folderPath || typeof folderPath !== 'string') {
    res.status(400).json({ success: false, error: 'path (string) is required in the body' });
    return;
  }
  try {
    await createProjectFolder(req.user!.id, req.params.projectId, folderPath);
    res.json({ success: true });
  } catch (error) {
    await handleFsError(res, error);
  }
});

app.delete('/api/projects/:projectId/file', requireAuth, async (req: AuthedRequest, res) => {
  const filePath = req.query.path as string | undefined;
  if (!filePath) {
    res.status(400).json({ success: false, error: 'path query param is required' });
    return;
  }
  try {
    await deleteProjectFile(req.user!.id, req.params.projectId, filePath);
    res.json({ success: true });
  } catch (error) {
    await handleFsError(res, error);
  }
});

// --- Project Runtime / Terminal ----------------------------------------
// Commands run inside an isolated Vercel Sandbox belonging to this project.
// The production NeuroCore filesystem is never used as the user's terminal.
app.post('/api/projects/:projectId/runtime/start', requireAuth, rateLimit, async (req: AuthedRequest, res) => {
  try {
    const { startProjectRuntime } = require('./services/projectRuntime') as typeof import('./services/projectRuntime');
    const runtime = await startProjectRuntime(req.user!.id, req.params.projectId);
    res.json({ success: true, runtime });
  } catch (error: any) {
    await reportError(res, 502, error?.message || 'Failed to start project runtime', error, 'Project runtime start error:');
  }
});

app.post('/api/projects/:projectId/runtime/sync', requireAuth, rateLimit, async (req: AuthedRequest, res) => {
  try {
    const { syncProjectRuntime } = require('./services/projectRuntime') as typeof import('./services/projectRuntime');
    const result = await syncProjectRuntime(req.user!.id, req.params.projectId);
    res.json({ success: true, ...result });
  } catch (error: any) {
    await reportError(res, 502, error?.message || 'Failed to sync project runtime', error, 'Project runtime sync error:');
  }
});

app.post('/api/projects/:projectId/terminal', requireAuth, rateLimit, async (req: AuthedRequest, res) => {
  const { command, args } = req.body;
  if (!command || typeof command !== 'string') {
    res.status(400).json({ success: false, error: 'command is required' });
    return;
  }
  try {
    const { runProjectCommand } = require('./services/projectRuntime') as typeof import('./services/projectRuntime');
    const result = await runProjectCommand(req.user!.id, req.params.projectId, command, Array.isArray(args) ? args : []);
    res.json({ success: true, ...result });
  } catch (error) {
    await handleFsError(res, error);
  }
});

// --- Public preview / hosted site -------------------------------------
// No requireAuth — a plain browser tab can't send an Authorization header.
// /preview/:projectId/ is scoped only by the project's UUID being
// practically unguessable. /site/:slug/ is the same thing under a
// human-friendly published name. Both render straight from project_files
// on every request — there is no separate "build" step, so a project is
// live the instant the AI (or you) saves a file. Binary assets use a
// base64 marker in storage and are decoded before being sent to browsers.
function applyPublishedSiteCache(res: express.Response, filePath: string) {
  const normalizedPath = filePath.replace(/^\/+/, '');
  const isHashedAsset =
    /^assets\/[^/]+-[A-Za-z0-9_-]{8}\.[A-Za-z0-9]+$/.test(normalizedPath);

  if (isHashedAsset) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return;
  }

  if (normalizedPath.toLowerCase().endsWith('.html')) {
    res.setHeader('Cache-Control', 'no-cache');
  }
}

const MIME_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
};

app.use(['/preview', '/site'], (req, res, next) => {
  applyPublishedSiteSecurity(req, res);
  next();
});

// --- Subdomain-per-project hosting (optional) ------------------------------
// Once PUBLIC_SITE_BASE_DOMAIN is set AND DNS/a Load Balancer with a
// wildcard cert is pointed at this service (see deployment notes — Cloud
// Run's simple domain-mappings command has spotty wildcard support; a
// Google Cloud HTTPS Load Balancer + wildcard managed cert + Serverless NEG
// is the reliable path), a request to <slug>.<PUBLIC_SITE_BASE_DOMAIN>
// serves that project directly at the root, same content as /site/<slug>/.
// Falls through untouched for every other hostname (including this
// service's own Cloud Run URL), so nothing breaks if the domain isn't
// configured yet.
app.use(async (req, res, next) => {
  const base = env.PUBLIC_SITE_BASE_DOMAIN;
  if (!base) return next();

  const host = req.hostname; // Express already strips the port
  const suffix = `.${base}`;
  if (!host.endsWith(suffix) || host === base) return next();

  const subdomain = host.slice(0, -suffix.length);
  if (!subdomain || ['www', 'api', 'app'].includes(subdomain)) return next();

  applyPublishedSiteSecurity(req, res);

  try {
    const projectId = await getProjectIdBySlug(subdomain);
    if (!projectId) {
      res.status(404).type('text/plain').send('No published site found at this address.');
      return;
    }
    await servePreview(res, projectId, req.path.replace(/^[/]+/, ''), { countView: true });
  } catch (error) {
    console.error('Subdomain site error:', error);
    Sentry.captureException(error, { tags: { route: 'subdomain-site' } });
    await Sentry.flush(2000).catch(() => {});
    res.status(500).type('text/plain').send('Site failed to load.');
  }
});

function extIsHtml(filePath: string, content: string): boolean {
  return filePath.toLowerCase().endsWith('.html') || /<html[\s>]/i.test(content);
}

async function injectPwaHtml(projectId: string, content: string): Promise<string> {
  const config = await getProjectPwaConfig(projectId);
  const marker = '<!-- KX-PWA -->';
  const cleaned = content.replace(new RegExp('\\s*' + marker + '[\\s\\S]*?' + marker + '\\s*', 'g'), '');
  // Every site gets a favicon, so browsers do not show a blank placeholder. A site's own icon wins.
  const faviconMarker = '<!-- KX-FAVICON -->';
  const withoutFavicon = cleaned.replace(new RegExp('\\s*' + faviconMarker + '[\\s\\S]*?' + faviconMarker + '\\s*', 'g'), '');
  let page = withoutFavicon;
  if (/<html[\s>]/i.test(withoutFavicon) && /<\/head>/i.test(withoutFavicon) && !hasFaviconLink(withoutFavicon)) {
    page = withoutFavicon.replace(/<\/head>/i, () => faviconMarker + '\n<link rel="icon" type="image/png" href="./kx-favicon.png">\n' + faviconMarker + '</head>');
  }
  if (!config?.enabled || !/<html[\s>]/i.test(page)) return page;

  const ownerId = await getProjectOwnerId(projectId);
  const plan = ownerId ? await getUserPlan(ownerId) : undefined;
  const customIconUrl = await getProjectPwaIconPublicUrl(projectId, config, ownerId, plan);
  const hasThemeColor = /<meta\s+[^>]*name=["']theme-color["'][^>]*>/i.test(page);
  const withoutOldAppleIcon = customIconUrl
    ? page.replace(/<link\s+[^>]*rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*>/gi, '')
    : page;
  const htmlWithIcon = customIconUrl ? withoutOldAppleIcon : page;
  const snippet = marker + '\n'
    + '<link rel="manifest" href="./manifest.webmanifest">\n'
    + (customIconUrl ? '<link rel="apple-touch-icon" href="./pwa-icon-192.png">\n' : '')
    + (hasThemeColor ? '' : '<meta name="theme-color" content="' + config.themeColor + '">' + '\n')
    + '<script>if (\'serviceWorker\' in navigator) { window.addEventListener(\'load\', () => navigator.serviceWorker.register(\'./sw.js\', { scope: \'./\', updateViaCache: \'none\' }).catch(() => {})); }</script>\n'
    + marker;

  if (/<\/head>/i.test(htmlWithIcon)) return htmlWithIcon.replace(/<\/head>/i, () => snippet + '</head>');
  return htmlWithIcon.replace(/<body[^>]*>/i, (match) => snippet + match);
}
async function servePreview(res: express.Response, projectId: string, requestedPath: string, opts?: { countView?: boolean }) {
  if (await isProjectOwnerSuspended(projectId)) {
    res.status(503).type('text/plain').send('This site is unavailable.');
    return;
  }
  // Only real page loads on a published address count as a visit (never the owner's /preview, assets or bots).
  if (opts?.countView) {
    const request = res.req;
    if (shouldCountView({
      method: request.method,
      accept: request.headers.accept,
      userAgent: request.headers['user-agent'],
      secFetchDest: request.headers['sec-fetch-dest'] as string | undefined,
      path: requestedPath || '',
    })) recordSiteView(projectId);
  }
  let filePath = requestedPath || 'index.html';
  if (filePath === '') filePath = 'index.html';

  const pwaConfig = await getProjectPwaConfig(projectId);
  if (filePath === 'kx-favicon.png') {
    res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
    res.type('image/png').send(await getProjectPwaIconPng(projectId, 192));
    return;
  }
  if (
    filePath === 'manifest.webmanifest' ||
    filePath === 'sw.js' ||
    filePath === 'pwa-icon.svg' ||
    filePath === 'pwa-icon-192.png' ||
    filePath === 'pwa-icon-512.png'
  ) {
    if (!pwaConfig?.enabled) { res.status(404).type('text/plain').send('Not found.'); return; }
    if (filePath === 'manifest.webmanifest') {
      const colors = await getProjectPwaColors(projectId, pwaConfig);
      res.setHeader('Cache-Control', 'no-cache');
      res.type('application/manifest+json').send(buildPwaManifest(pwaConfig, colors));
      return;
    }
    if (filePath === 'sw.js') {
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Service-Worker-Allowed', './');
      res.type('application/javascript; charset=utf-8').send(buildPwaServiceWorker(projectId));
      return;
    }
    if (filePath === 'pwa-icon-192.png') {
      res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
      res.type('image/png').send(await getProjectPwaIconPng(projectId, 192));
      return;
    }
    if (filePath === 'pwa-icon-512.png') {
      res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
      res.type('image/png').send(await getProjectPwaIconPng(projectId, 512));
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.type('image/svg+xml').send(PWA_ICON_SVG);
    return;
  }

  // Modern Vite projects are published from compiled artifacts. This keeps
  // browsers from receiving raw TS/TSX and makes nested /site/:slug/ paths work.
  if (filePath === 'kx-env.js') {
    const ownerId = await getProjectOwnerId(projectId);
    if (!ownerId) {
      res.status(404).type('text/plain').send('Project not found.');
      return;
    }
    const script = await buildPublicEnvScript(ownerId, projectId);
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/javascript; charset=utf-8').send(script);
    return;
  }

  if (await hasPublishedBuild(projectId)) {
    let file = await readPublishedBuildFile(projectId, filePath);
    if (!file && !filePath.includes('.')) {
      file = await readPublishedBuildFile(projectId, 'index.html');
    }
    if (!file || file.is_folder) {
      res.status(404).type('text/plain').send('Not found.');
      return;
    }
    const servedPath = !filePath.includes('.') ? 'index.html' : filePath;
    let content = file.content ?? '';
    if (extIsHtml(servedPath, content)) content = await injectPwaHtml(projectId, content);
    if (content.startsWith('__KX_BINARY_BASE64__:')) {
      const binary = Buffer.from(content.slice('__KX_BINARY_BASE64__:'.length), 'base64');
      const ext = (servedPath.split('.').pop() || '').toLowerCase();
      applyPublishedSiteCache(res, servedPath);
      res.type(MIME_TYPES[ext] || 'application/octet-stream').send(binary);
      return;
    }
    const ext = (servedPath.split('.').pop() || '').toLowerCase();
    applyPublishedSiteCache(res, servedPath);
    res.type(MIME_TYPES[ext] || 'text/plain; charset=utf-8').send(content);
    return;
  }

  // Legacy/static projects continue to be served directly from source files.


  let file = await readProjectFilePublic(projectId, filePath);
  if (!file && !filePath.includes('.')) {
    file = await readProjectFilePublic(projectId, 'index.html');
  }
  if (!file || file.is_folder) {
    res.status(404).type('text/plain').send('Not found. Ask Kai to create an index.html to get started.');
    return;
  }
  const servedPath = file ? (filePath.includes('.') || filePath === 'index.html' ? filePath : 'index.html') : filePath;
  const ext = servedPath.split('.').pop() || '';
  applyPublishedSiteCache(res, servedPath);
  let content = file.content ?? '';
  if (extIsHtml(servedPath, content)) content = await injectPwaHtml(projectId, content);
  if (content.startsWith('__KX_BINARY_BASE64__:')) {
    const binary = Buffer.from(content.slice('__KX_BINARY_BASE64__:'.length), 'base64');
    res.type(MIME_TYPES[ext.toLowerCase()] || 'application/octet-stream').send(binary);
    return;
  }
  res.type(MIME_TYPES[ext.toLowerCase()] || 'text/plain; charset=utf-8').send(content);
}

// Admin-only: email the owner of a flag a clear warning. Recorded in the audit log.
app.post('/api/admin/flags/:id/warn', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
    const result = await warnFlagOwner(req.user!.id, String(req.params.id), note);
    res.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof WarningError) { res.status(error.status).json({ success: false, error: error.message }); return; }
    await reportError(res, 500, 'Failed to send the warning', error, 'Flag warning error:');
  }
});

// Restore points (whole-project snapshots).
app.get('/api/projects/:projectId/snapshots', requireAuth, async (req: AuthedRequest, res) => {
  try {
    res.json({ success: true, ...(await listSnapshots(req.user!.id, req.params.projectId)) });
  } catch (error) { await handleFsError(res, error); }
});
app.post('/api/projects/:projectId/snapshots', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const label = typeof req.body?.label === 'string' ? req.body.label : undefined;
    res.json({ success: true, ...(await saveSnapshot(req.user!.id, req.params.projectId, label)) });
  } catch (error) { await handleFsError(res, error); }
});
app.post('/api/projects/:projectId/snapshots/:snapshotId/restore', requireAuth, async (req: AuthedRequest, res) => {
  try {
    res.json({ success: true, ...(await restoreSnapshot(req.user!.id, req.params.projectId, req.params.snapshotId)) });
  } catch (error) { await handleFsError(res, error); }
});
app.delete('/api/projects/:projectId/snapshots/:snapshotId', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await deleteSnapshot(req.user!.id, req.params.projectId, req.params.snapshotId);
    res.json({ success: true });
  } catch (error) { await handleFsError(res, error); }
});

// Page views for a published site (owner, editors and viewers of the project).
app.get('/api/projects/:projectId/views', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await assertProjectRole(req.user!.id, req.params.projectId, 'viewer');
    const stats = await getSiteViewStats(req.params.projectId);
    res.json({ success: true, ...stats });
  } catch (error) {
    await handleFsError(res, error);
  }
});

// How much of the plan's project storage this account has used (source files only).
app.get('/api/account/storage', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const storage = await getUserStorage(req.user!.id);
    res.json({ success: true, ...storage });
  } catch (error) {
    await reportError(res, 500, 'Failed to load storage usage', error, 'Storage usage error:');
  }
});

// Account status and data export. Both stay reachable for suspended accounts (see
// isAllowedWhenSuspended) so people can see why they are blocked and take their work.
app.get('/api/account/status', requireAuth, async (req: AuthedRequest, res) => {
  try {
    forgetSuspensionCache(req.user!.id);
    const status = await getAccountSuspension(req.user!.id);
    res.json({ success: true, ...status });
  } catch (error) {
    await reportError(res, 500, 'Failed to load account status', error, 'Account status error:');
  }
});

const lastExportAt = new Map<string, number>();
app.post('/api/account/export', requireAuth, async (req: AuthedRequest, res) => {
  const previous = lastExportAt.get(req.user!.id) ?? 0;
  if (Date.now() - previous < 60_000) {
    res.status(429).json({ success: false, error: 'Please wait a minute before preparing another export.' });
    return;
  }
  lastExportAt.set(req.user!.id, Date.now());
  try {
    const result = await createAccountExport(req.user!.id, req.user!.email);
    res.json({ success: true, ...result });
  } catch (error) {
    await reportError(res, 500, 'Failed to prepare your export', error, 'Account export error:');
  }
});

// Permanent account deletion. The person must type their own email; the server checks it against the signed-in account.
const lastDeleteAt = new Map<string, number>();
app.post('/api/account/delete', requireAuth, async (req: AuthedRequest, res) => {
  if (!confirmationMatches(req.body?.confirm, req.user!.email)) {
    res.status(400).json({ success: false, error: 'Type your account email exactly to confirm.' });
    return;
  }
  if (Date.now() - (lastDeleteAt.get(req.user!.id) ?? 0) < 30_000) {
    res.status(429).json({ success: false, error: 'Please wait a moment and try again.' });
    return;
  }
  lastDeleteAt.set(req.user!.id, Date.now());
  try {
    await deleteAccount(req.user!.id);
    res.json({ success: true });
  } catch (error) {
    await reportError(res, 500, 'Could not delete your account. Nothing else was changed; try again or contact support.', error, 'Account delete error:');
  }
});

// Custom domain management. Vercel registration/verification stays server-side so the
// Vercel API token is never exposed to the browser.
app.get('/api/domains', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('custom_domains')
      .select('*, projects(id, name)')
      .eq('user_id', req.user!.id)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    res.json({ success: true, domains: data ?? [] });
  } catch (error) {
    await reportError(res, 500, 'Failed to load domains', error, 'Domains list error:');
  }
});

app.post('/api/domains', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const projectId = String(req.body?.projectId || '');
    const domain = String(req.body?.domain || '');
    if (!projectId || !domain) {
      res.status(400).json({ success: false, error: 'Project and domain are required.' });
      return;
    }
    const result = await addCustomDomain(req.user!.id, projectId, domain);
    res.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof DomainError) {
      res.status(400).json({ success: false, error: error.message });
      return;
    }
    await reportError(res, 400, 'Failed to connect domain', error, 'Domain add error:');
  }
});

app.post('/api/domains/:id/verify', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const result = await verifyCustomDomain(req.user!.id, req.params.id);
    res.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof DomainError) {
      res.status(400).json({ success: false, error: error.message });
      return;
    }
    await reportError(res, 400, 'Failed to verify domain', error, 'Domain verify error:');
  }
});

app.delete('/api/domains/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await removeCustomDomain(req.user!.id, req.params.id);
    res.json({ success: true });
  } catch (error) {
    await reportError(res, 400, 'Failed to remove domain', error, 'Domain remove error:');
  }
});

app.get(/^\/preview\/([^/]+)\/?(.*)$/, async (req, res) => {
  try {
    await servePreview(res, req.params[0], req.params[1]);
  } catch (error) {
    console.error('Preview error:', error);
    Sentry.captureException(error, { tags: { route: 'preview' } });
    await Sentry.flush(2000).catch(() => {});
    res.status(500).type('text/plain').send('Preview failed to load.');
  }
});

// Per-project addresses: https://<slug>.site.kingxtech.name.ng/ serves that project
// from the root path. Each project gets its own browser origin, so one site cannot
// read another site's storage or act as it.
app.use(async (req, res, next) => {
  const slug = slugFromSiteHost(req.hostname);
  if (!slug) return next();
  try {
    const projectId = await getProjectIdBySlug(slug);
    if (!projectId) {
      res.status(404).type('text/plain').send('No published site found at this address.');
      return;
    }
    applyPublishedSiteSecurity(req, res);
    let requestPath = req.path;
    while (requestPath.startsWith('/')) requestPath = requestPath.slice(1);
    await servePreview(res, projectId, requestPath, { countView: true });
  } catch (error) {
    console.error('Site subdomain route error:', error);
    Sentry.captureException(error, { tags: { route: 'site-subdomain' } });
    await Sentry.flush(2000).catch(() => {});
    res.status(500).type('text/plain').send('Site failed to load.');
  }
});

// Custom domains: Vercel routes the hostname to NeuroCore, then we resolve
// the verified hostname to its KingxTech project and serve that project's
// compiled production build from the root path.
app.use(async (req, res, next) => {
  const host = req.hostname.toLowerCase();
  if (!host || host === 'site.kingxtech.name.ng' || host.endsWith('.site.kingxtech.name.ng') || host.endsWith('.vercel.app') || host.endsWith('.vercel.run')) return next();
  try {
    const projectId = await getProjectIdByCustomDomain(host);
    if (!projectId) return next();
    applyPublishedSiteSecurity(req, res);
    let requestPath = req.path;
    while (requestPath.startsWith('/')) requestPath = requestPath.slice(1);
    await servePreview(res, projectId, requestPath, { countView: true });
  } catch (error) {
    console.error('Custom domain route error:', error);
    Sentry.captureException(error, { tags: { route: 'custom-domain' } });
    await Sentry.flush(2000).catch(() => {});
    res.status(500).type('text/plain').send('Custom domain failed to load.');
  }
});

// Clean published-site URLs on the custom site host:
// https://site.kingxtech.name.ng/<slug>/
// The hostname is checked explicitly so normal API routes on NeuroCore
// are never interpreted as site slugs.
app.get(/^\/([^/]+)\/?(.*)$/, async (req, res, next) => {
  if (req.hostname !== 'site.kingxtech.name.ng') return next();
  // API routes mounted after this one (api/index.ts) must not be read as a site called "api".
  if (req.params[0] === 'api') return next();
  applyPublishedSiteSecurity(req, res);
  try {
    const slug = req.params[0];
    const projectId = await getProjectIdBySlug(slug);
    if (!projectId) {
      res.status(404).type('text/plain').send('No published site found at this address.');
      return;
    }

    // Keep published project URLs directory-shaped so relative assets,
    // manifests, service workers, and icons resolve under /<slug>/.
    // req.originalUrl contributes only the query string here, preserving it
    // across the canonical 301 redirect.
    if (!req.path.endsWith('/') && req.params[1] === '') {
      const queryString = req.originalUrl.slice(req.path.length);
      res.redirect(301, `${req.path}/${queryString}`);
      return;
    }

    await servePreview(res, projectId, req.params[1], { countView: true });
  } catch (error) {
    console.error('Custom site route error:', error);
    Sentry.captureException(error, { tags: { route: 'custom-site' } });
    await Sentry.flush(2000).catch(() => {});
    res.status(500).type('text/plain').send('Site failed to load.');
  }
});

app.get(/^\/site\/([^/]+)\/?(.*)$/, async (req, res) => {
  applyPublishedSiteSecurity(req, res);
  try {
    const projectId = await getProjectIdBySlug(req.params[0]);
    if (!projectId) {
      res.status(404).type('text/plain').send('No published site found at this address.');
      return;
    }
    await servePreview(res, projectId, req.params[1], { countView: true });
  } catch (error) {
    console.error('Site error:', error);
    Sentry.captureException(error, { tags: { route: 'site' } });
    await Sentry.flush(2000).catch(() => {});
    res.status(500).type('text/plain').send('Site failed to load.');
  }
});

app.get('/healthz', (_req, res) => res.json({ ok: true }));

export = app;

// Keep app.listen only for local/Cloud Run execution.
if (!process.env.VERCEL) {
  const PORT = env.PORT;
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}