import test from 'node:test';
import assert from 'node:assert/strict';
import {
  executeWithFailover,
  getAIProviderStatus,
  isUsableChatModel,
  rankChatModels,
  safeJsonParse,
  type ActiveProviderId,
} from './aiProviders.ts';

function buildTestChain(opts: { groqKey?: string | null; sambanovaKey?: string | null }) {
  return [
    {
      id: 'groq' as ActiveProviderId,
      label: 'Groq',
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      model: 'llama-3.3-70b-versatile',
      getApiKey: () => opts.groqKey ?? null,
    },
    {
      id: 'sambanova' as ActiveProviderId,
      label: 'SambaNova',
      endpoint: 'https://api.sambanova.ai/v1/chat/completions',
      model: 'Meta-Llama-3.3-70B-Instruct',
      getApiKey: () => opts.sambanovaKey ?? null,
    },
  ];
}

test('Groq primary succeeds without invoking SambaNova backup', async () => {
  const called: ActiveProviderId[] = [];

  const result = await executeWithFailover({
    operationLabel: 'Test syllabus extraction',
    systemPrompt: 'Return JSON.',
    userPrompt: 'Extract syllabus.',
    _chainOverride: buildTestChain({ groqKey: 'test-groq-key', sambanovaKey: 'test-samba-key' }),
    _transport: async (provider) => {
      called.push(provider.id);
      return JSON.stringify({
        subjects: [{ subjectName: 'Engineering Mathematics', subjectCode: 'MA101BS' }],
      });
    },
    validate: (parsed) => {
      if (!Array.isArray(parsed.subjects)) {
        throw new Error('Missing subjects array');
      }
      return parsed.subjects as { subjectName: string; subjectCode: string }[];
    },
  });

  assert.equal(result.providerUsed, 'groq');
  assert.equal(result.failoverUsed, false);
  assert.deepEqual(result.attemptedProviders, ['groq']);
  assert.deepEqual(called, ['groq']);
  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].subjectCode, 'MA101BS');
});

test('Groq rate limit or API error automatically fails over to SambaNova', async () => {
  const called: ActiveProviderId[] = [];

  const result = await executeWithFailover({
    operationLabel: 'Test topic answer',
    systemPrompt: 'Return JSON.',
    userPrompt: 'Solve eigenvalue problem.',
    _chainOverride: buildTestChain({ groqKey: 'test-groq-key', sambanovaKey: 'test-samba-key' }),
    _transport: async (provider) => {
      called.push(provider.id);
      if (provider.id === 'groq') {
        throw new Error('HTTP 429 (rate limit reached)');
      }
      return JSON.stringify({
        directAnswer: 'Eigenvalues are $\\lambda = 2, 3$.',
        simpleExplanation: 'Found from $\\det(A - \\lambda I) = 0$.',
      });
    },
    validate: (parsed) => {
      if (typeof parsed.directAnswer !== 'string' || !parsed.directAnswer) {
        throw new Error('Empty directAnswer');
      }
      return parsed;
    },
  });

  assert.equal(result.providerUsed, 'sambanova');
  assert.equal(result.failoverUsed, true);
  assert.deepEqual(result.attemptedProviders, ['groq', 'sambanova']);
  assert.deepEqual(called, ['groq', 'sambanova']);
});

test('Invalid JSON schema from Groq triggers SambaNova failover and validation', async () => {
  const called: ActiveProviderId[] = [];

  const result = await executeWithFailover({
    operationLabel: 'Syllabus extraction',
    systemPrompt: 'Return JSON.',
    userPrompt: 'Extract PDF.',
    _chainOverride: buildTestChain({ groqKey: 'test-groq-key', sambanovaKey: 'test-samba-key' }),
    _transport: async (provider) => {
      called.push(provider.id);
      if (provider.id === 'groq') {
        return JSON.stringify({ wrongKey: true });
      }
      return JSON.stringify({ subjects: [{ subjectName: 'Data Structures' }] });
    },
    validate: (parsed) => {
      if (!Array.isArray(parsed.subjects)) {
        throw new Error('Provider returned JSON without a valid subjects array.');
      }
      return parsed.subjects;
    },
  });

  assert.equal(result.providerUsed, 'sambanova');
  assert.equal(result.failoverUsed, true);
  assert.deepEqual(called, ['groq', 'sambanova']);
});

test('Both Groq and SambaNova failing returns a clear retry error without leaking keys', async () => {
  await assert.rejects(
    async () => {
      await executeWithFailover({
        operationLabel: 'Syllabus extraction',
        systemPrompt: 'Return JSON.',
        userPrompt: 'Extract PDF.',
        _chainOverride: buildTestChain({
          groqKey: 'gsk_secret_should_never_leak',
          sambanovaKey: 'samba-secret-key',
        }),
        _transport: async (provider) => {
          throw new Error(
            provider.id === 'groq'
              ? 'HTTP 503 with Bearer gsk_secret_should_never_leak'
              : 'HTTP 500 service temporarily unavailable'
          );
        },
        validate: (parsed) => parsed,
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.match(err.message, /Groq/i);
      assert.match(err.message, /SambaNova/i);
      assert.match(err.message, /retry/i);
      assert.ok(!err.message.includes('gsk_secret_should_never_leak'));
      return true;
    }
  );
});

test('No configured providers reports clear missing-key error mentioning Gemini disabled', async () => {
  await assert.rejects(
    async () => {
      await executeWithFailover({
        operationLabel: 'AI unit guide generation',
        systemPrompt: 'Return JSON.',
        userPrompt: 'Generate guide.',
        _chainOverride: buildTestChain({ groqKey: null, sambanovaKey: null }),
        validate: (parsed) => parsed,
      });
    },
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.match(err.message, /GROQ_API_KEY/);
      assert.match(err.message, /SAMBANOVA_API_KEY/);
      assert.match(err.message, /Gemini is disabled/i);
      return true;
    }
  );
});

test('getAIProviderStatus keeps Gemini and OpenAI disabled and Ollama off by default', () => {
  const prevOllama = process.env.ENABLE_OLLAMA;
  try {
    delete process.env.ENABLE_OLLAMA;
    const status = getAIProviderStatus();
    assert.equal(status.gemini, false);
    assert.equal(status.ollama, false);
    assert.ok(status.disabledProviders.includes('gemini'));
    assert.ok(status.disabledProviders.includes('openai'));
    assert.notEqual(status.primaryProvider, 'gemini');
    assert.notEqual(status.backupProvider, 'gemini');
    assert.ok(status.models.groq.length > 0);
    assert.ok(status.models.sambanova.length > 0);
  } finally {
    if (prevOllama === undefined) delete process.env.ENABLE_OLLAMA;
    else process.env.ENABLE_OLLAMA = prevOllama;
  }
});

test('safeJsonParse strips markdown fences and rejects non-JSON text', () => {
  const parsed = safeJsonParse('```json\n{"subjects":[{"subjectName":"OS"}]}\n```');
  assert.deepEqual(parsed, { subjects: [{ subjectName: 'OS' }] });
  assert.throws(() => safeJsonParse('Not valid JSON at all'), /valid structured JSON/i);
});

test('fast mode tries Groq 8B first and falls back cleanly on error', async () => {
  const calledModels: string[] = [];
  const chain = [
    {
      id: 'groq' as ActiveProviderId,
      label: 'Groq Fast',
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      model: 'llama-3.1-8b-instant',
      getApiKey: () => 'test-groq-key',
    },
    ...buildTestChain({ groqKey: 'test-groq-key', sambanovaKey: 'test-samba-key' }),
  ];

  const fastRes = await executeWithFailover({
    operationLabel: 'Quick topic answer',
    systemPrompt: 'Return JSON.',
    userPrompt: 'Explain deadlock.',
    mode: 'fast',
    _chainOverride: chain,
    _transport: async (provider) => {
      calledModels.push(provider.model);
      return JSON.stringify({ simpleExplanation: 'Four Coffman conditions cause deadlock.' });
    },
    validate: (parsed) => parsed,
  });

  assert.equal(fastRes.providerUsed, 'groq');
  assert.equal(fastRes.failoverUsed, false);
  assert.deepEqual(calledModels, ['llama-3.1-8b-instant']);
});

test('getAIProviderStatus ignores key-like or UUID values placed in *_MODEL env vars', () => {
  const prevGroq = process.env.GROQ_MODEL;
  const prevSamba = process.env.SAMBANOVA_MODEL;
  try {
    process.env.GROQ_MODEL = 'gsk_fake_key_placed_in_model_var_1234567890';
    process.env.SAMBANOVA_MODEL = '12345678-1234-1234-1234-1234567890ab';
    const status = getAIProviderStatus();
    assert.ok(!status.models.groq.includes('gsk_'));
    assert.ok(!status.models.sambanova.includes('12345678-'));
    assert.ok(!status.statusMessage.includes('gsk_'));
    assert.ok(!status.statusMessage.includes('12345678-'));
    assert.equal(status.models.groq, 'llama-3.1-8b-instant / llama-3.3-70b-versatile');
    assert.equal(status.models.sambanova, 'Meta-Llama-3.3-70B-Instruct');
  } finally {
    if (prevGroq === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = prevGroq;
    if (prevSamba === undefined) delete process.env.SAMBANOVA_MODEL;
    else process.env.SAMBANOVA_MODEL = prevSamba;
  }
});

test('isUsableChatModel and rankChatModels skip audio/guard models and rank properly', () => {
  const ids = [
    'whisper-large-v3-turbo',
    'meta-llama/llama-prompt-guard-2-86m',
    'openai/gpt-oss-120b',
    'llama-3.1-8b-instant',
    'openai/gpt-oss-20b',
    'playai-tts',
  ];
  assert.equal(isUsableChatModel('whisper-large-v3-turbo'), false);
  assert.equal(isUsableChatModel('playai-tts'), false);
  assert.equal(isUsableChatModel('openai/gpt-oss-120b'), true);

  const fastRanked = rankChatModels(ids, 'fast');
  assert.equal(fastRanked[0], 'llama-3.1-8b-instant');
  assert.ok(!fastRanked.includes('whisper-large-v3-turbo'));

  const accurateRanked = rankChatModels(ids, 'accurate');
  assert.equal(accurateRanked[0], 'openai/gpt-oss-120b');
});

test('safeJsonParse strips <think> reasoning tags before parsing JSON', () => {
  const parsed = safeJsonParse('<think>Checking eigenvalues: trace = 5, det = 6.</think>\n{"directAnswer":"2 and 3"}');
  assert.deepEqual(parsed, { directAnswer: '2 and 3' });
});
