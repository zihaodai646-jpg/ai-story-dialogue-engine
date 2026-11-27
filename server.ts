import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  modifyTemplate,
  generateTemplateStepByStep,
  generateTemplate,
  generateGameImage,
  generateCharacterPortrait,
  generateDailyEvent,
  generateGameStep,
  generateHistoryChunkSummary,
  generateCharacterSettlementSummary,
  generateFinalSettlement,
  updateBiographies,
  generateShortDialogue,
  probeApiQuota
} from './server/gemini.ts';
import { apiUsageTracker } from './server/apiUsageTracker.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '50mb' }));

function extractErrorDetails(err: any): { status: number; message: string } {
  const rawStatus = Number(err?.status || err?.code);
  const status = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  const message = err?.message || (typeof err === 'string' ? err : 'Internal server error');
  return { status, message };
}

function attachAbortController(res: express.Response): AbortController {
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) {
      controller.abort();
    }
  });
  return controller;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/gemini/usage', (_req, res) => {
  res.json(apiUsageTracker.getSnapshot());
});

app.post('/api/gemini/usage/reset', (_req, res) => {
  apiUsageTracker.resetStats();
  res.json(apiUsageTracker.getSnapshot());
});

app.post('/api/gemini/probe-quota', async (req, res) => {
  try {
    const includeImageCheck = Boolean(req.body?.includeImageCheck);
    const result = await probeApiQuota(includeImageCheck);
    res.json(result);
  } catch (err: any) {
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

app.post('/api/gemini/modify-template', async (req, res) => {
  const controller = attachAbortController(res);
  try {
    const { template, instruction, preferredModel } = req.body;
    const result = await modifyTemplate(template, instruction, preferredModel, controller.signal);
    res.json(result);
  } catch (err: any) {
    if (err?.message === 'Aborted') return;
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

app.post('/api/gemini/template-step-by-step', async (req, res) => {
  const controller = attachAbortController(res);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: any) => {
    if (res.writableEnded || controller.signal.aborted) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const keepaliveTimer = setInterval(() => {
    if (!res.writableEnded && !controller.signal.aborted) {
      res.write(': keepalive\n\n');
    }
  }, 10000);

  try {
    const { userInput, apiConfig, novelInfo, presetPlot, realityMode, narrativeMode, eventImmersive, mapPrompt, targetEventCount, powerSystemName } = req.body;
    const template = await generateTemplateStepByStep(
      userInput,
      (stage, progress) => {
        sendEvent('progress', { stage, progress });
      },
      apiConfig,
      controller.signal,
      novelInfo,
      presetPlot,
      realityMode,
      narrativeMode,
      eventImmersive,
      mapPrompt,
      targetEventCount,
      powerSystemName
    );
    sendEvent('result', { template });
    res.end();
  } catch (err: any) {
    if (err?.message === 'Aborted' || controller.signal.aborted) {
      if (!res.writableEnded) res.end();
      return;
    }
    const { status, message } = extractErrorDetails(err);
    sendEvent('error', { error: message, status });
    res.end();
  } finally {
    clearInterval(keepaliveTimer);
  }
});

app.post('/api/gemini/generate-template', async (req, res) => {
  const controller = attachAbortController(res);
  try {
    const { userInput, preferredModel, novelInfo, presetPlot, realityMode, narrativeMode, eventImmersive, mapPrompt, targetEventCount, powerSystemName } = req.body;
    const result = await generateTemplate(
      userInput,
      preferredModel,
      controller.signal,
      novelInfo,
      presetPlot,
      realityMode,
      narrativeMode,
      eventImmersive,
      mapPrompt,
      targetEventCount,
      powerSystemName
    );
    res.json(result);
  } catch (err: any) {
    if (err?.message === 'Aborted') return;
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

app.post('/api/gemini/generate-image', async (req, res) => {
  const controller = attachAbortController(res);
  try {
    const { narrative, characters, customStyle, uncensoredMode, preferredModel } = req.body;
    const imageUrl = await generateGameImage(
      narrative,
      characters,
      customStyle,
      uncensoredMode,
      preferredModel,
      controller.signal
    );
    res.json({ imageUrl });
  } catch (err: any) {
    if (err?.message === 'Aborted') return;
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

app.post('/api/gemini/generate-portrait', async (req, res) => {
  const controller = attachAbortController(res);
  try {
    const { character, customStyle, uncensoredMode, preferredModel } = req.body;
    const imageUrl = await generateCharacterPortrait(
      character,
      customStyle,
      uncensoredMode,
      preferredModel,
      controller.signal
    );
    res.json({ imageUrl });
  } catch (err: any) {
    if (err?.message === 'Aborted') return;
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

app.post('/api/gemini/daily-event', async (req, res) => {
  const controller = attachAbortController(res);
  try {
    const {
      activity,
      gameState,
      targetCharacter,
      heartbeatMode,
      uncensoredMode,
      plotMode,
      preferredModel,
      history,
      shoppingInfo,
      workInfo
    } = req.body;
    const result = await generateDailyEvent(
      activity,
      gameState,
      targetCharacter,
      heartbeatMode,
      uncensoredMode,
      plotMode,
      preferredModel,
      controller.signal,
      history,
      shoppingInfo,
      workInfo
    );
    res.json(result);
  } catch (err: any) {
    if (err?.message === 'Aborted') return;
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

app.post('/api/gemini/game-step', async (req, res) => {
  const controller = attachAbortController(res);
  try {
    const {
      userInput,
      currentState,
      recentInteractions,
      heartbeatMode,
      longTextMode,
      uncensoredMode,
      plotMode,
      preferredModel,
      writingStylePrompt
    } = req.body;
    const result = await generateGameStep(
      userInput,
      currentState,
      recentInteractions,
      heartbeatMode,
      longTextMode,
      uncensoredMode,
      plotMode,
      preferredModel,
      controller.signal,
      writingStylePrompt
    );
    res.json(result);
  } catch (err: any) {
    if (err?.message === 'Aborted') return;
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

app.post('/api/gemini/history-summary', async (req, res) => {
  const controller = attachAbortController(res);
  try {
    const { historyEntries, startIndex, preferredModel } = req.body;
    const summary = await generateHistoryChunkSummary(
      historyEntries,
      startIndex,
      preferredModel,
      controller.signal
    );
    res.json({ summary });
  } catch (err: any) {
    if (err?.message === 'Aborted') return;
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

app.post('/api/gemini/character-summary', async (req, res) => {
  const controller = attachAbortController(res);
  try {
    const { character, historySummaries, preferredModel, context } = req.body;
    const summary = await generateCharacterSettlementSummary(
      character,
      historySummaries,
      preferredModel,
      controller.signal,
      context
    );
    res.json({ summary });
  } catch (err: any) {
    if (err?.message === 'Aborted') return;
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

app.post('/api/gemini/final-settlement', async (req, res) => {
  const controller = attachAbortController(res);
  try {
    const { templateName, templateDescription, characterSummaries, historySummaries, preferredModel, auditMeta } = req.body;
    const result = await generateFinalSettlement(
      templateName,
      templateDescription,
      characterSummaries,
      historySummaries,
      preferredModel,
      controller.signal,
      auditMeta
    );
    res.json(result);
  } catch (err: any) {
    if (err?.message === 'Aborted') return;
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

app.post('/api/gemini/update-biographies', async (req, res) => {
  const controller = attachAbortController(res);
  try {
    const { gameState, history, preferredModel } = req.body;
    const result = await updateBiographies(
      gameState,
      history,
      preferredModel,
      controller.signal
    );
    res.json(result);
  } catch (err: any) {
    if (err?.message === 'Aborted') return;
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

app.post('/api/gemini/short-dialogue', async (req, res) => {
  const controller = attachAbortController(res);
  try {
    const {
      gameState,
      targetCharacter,
      interactionType,
      userInput,
      plotMode,
      preferredModel,
      history,
      extraOptions
    } = req.body;
    const result = await generateShortDialogue(
      gameState,
      targetCharacter,
      interactionType,
      userInput,
      plotMode,
      preferredModel,
      controller.signal,
      history,
      extraOptions
    );
    res.json(result);
  } catch (err: any) {
    if (err?.message === 'Aborted') return;
    const { status, message } = extractErrorDetails(err);
    res.status(status).json({ error: message, status });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
  server.requestTimeout = 0;
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
