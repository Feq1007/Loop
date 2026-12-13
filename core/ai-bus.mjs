import fs from 'node:fs/promises';

const DEFAULT_SYSTEM_PROMPT =
  '你是用户的个人工作台深度协作伙伴。擅长结构化思考、灵感发散、风险批判与执行拆解。回答请精炼、有洞察、善用列表。';

const CAPABILITY_SLOTS = ['llm', 'vision', 'asr', 'tts', 'image', 'video'];

function defaultProviders() {
  return {
    deepseek: {
      label: 'DeepSeek',
      type: 'openai',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      model: 'deepseek-chat'
    },
    openai: {
      label: 'OpenAI 兼容接口',
      type: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      model: 'gpt-4o-mini'
    },
    gemini: {
      label: 'Google Gemini API',
      type: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      apiKey: '',
      model: 'gemini-2.5-flash'
    },
    kimi: {
      label: 'Moonshot / Kimi',
      type: 'openai',
      baseUrl: 'https://api.moonshot.cn/v1',
      apiKey: '',
      model: 'moonshot-v1-8k'
    },
    qwen: {
      label: '阿里通义千问 (DashScope)',
      type: 'openai',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      apiKey: '',
      model: 'qwen-plus'
    },
    ollama: {
      label: '本地 Ollama',
      type: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      apiKey: '',
      model: 'qwen2.5:7b'
    }
  };
}

function maskSecret(sk) {
  const s = String(sk || '').trim();
  if (!s) return '';
  if (s.length <= 10) return '****';
  return `${s.slice(0, 6)}****${s.slice(-4)}`;
}

function isMaskedSecret(sk) {
  return String(sk || '').includes('****');
}

function parseEnvContent(raw) {
  const map = {};
  const lines = String(raw || '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const m = trimmed.match(/^([A-Za-z0-9_.-]+)\s*[=:：]\s*(.+)$/);
    if (!m) continue;
    const key = m[1].trim().toLowerCase();
    const val = m[2].trim().replace(/^["']|["']$/g, '');
    if (val) map[key] = val;
  }
  return map;
}

function defaultCapabilities() {
  return {
    llm: {
      label: '文本与结构化推理 (LLM)',
      enabled: true,
      mode: 'inherit',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      model: 'gpt-4o-mini',
      toolId: ''
    },
    vision: {
      label: '多模态视觉理解 (Vision)',
      enabled: true,
      mode: 'inherit',
      provider: '',
      baseUrl: '',
      apiKey: '',
      model: '',
      toolId: ''
    },
    asr: {
      label: '语音转文字 (ASR)',
      enabled: false,
      mode: 'local',
      provider: 'local-tool',
      baseUrl: '',
      apiKey: '',
      model: 'sensevoice',
      toolId: 'sensevoice-asr'
    },
    tts: {
      label: '语音合成 (TTS)',
      enabled: false,
      mode: 'local',
      provider: 'local-tool',
      baseUrl: '',
      apiKey: '',
      model: 'cosyvoice-v2',
      toolId: 'cosyvoice-v2'
    },
    image: {
      label: '图像生成 (Image)',
      enabled: false,
      mode: 'local',
      provider: 'local-tool',
      baseUrl: '',
      apiKey: '',
      model: '',
      toolId: 'comfyui-aki'
    },
    video: {
      label: '视频生成 (Video)',
      enabled: false,
      mode: 'cloud',
      provider: '',
      baseUrl: '',
      apiKey: '',
      model: '',
      toolId: ''
    }
  };
}

/**
 * Core AI Capability Bus:
 * - 100% backward compatible with flat ai-config.json (provider/baseUrl/apiKey/model/systemPrompt)
 * - Extends ai-config.json with multi-capability slots (llm/vision/asr/tts/image/video)
 * - Allows plugins to register custom adapters without polluting core
 */
export function createAiBus({ configPath, envPath = '', maxLogs = 50 }) {
  const customAdapters = new Map(); // capability -> Map(name, handler)
  const callLogs = [];

  function pushLog(entry) {
    callLogs.unshift({ ts: new Date().toISOString(), ...entry });
    if (callLogs.length > maxLogs) callLogs.length = maxLogs;
  }

  async function readEnvKeys() {
    if (!envPath) return {};
    try {
      const raw = await fs.readFile(envPath, 'utf-8');
      return parseEnvContent(raw);
    } catch {
      return {};
    }
  }

  async function readConfig() {
    const capDefaults = defaultCapabilities();
    const providerDefaults = defaultProviders();
    const envKeys = await readEnvKeys();

    let rawObj = {};
    try {
      rawObj = JSON.parse(await fs.readFile(configPath, 'utf-8'));
    } catch {
      rawObj = {};
    }

    const providers = {};
    for (const [id, def] of Object.entries(providerDefaults)) {
      providers[id] = { ...def, ...(rawObj.providers?.[id] || {}) };
    }
    if (rawObj.providers && typeof rawObj.providers === 'object') {
      for (const [id, val] of Object.entries(rawObj.providers)) {
        if (!providers[id] && val && typeof val === 'object') {
          providers[id] = {
            label: val.label || id,
            type: val.type || 'openai',
            baseUrl: val.baseUrl || '',
            apiKey: val.apiKey || '',
            model: val.model || ''
          };
        }
      }
    }

    // Hydrate empty apiKeys from config/.env (supports deepseek：sk-xxx, openai=..., gemini=..., kimi=..., qwen=...)
    const envAliases = {
      deepseek: ['deepseek', 'deepseek_api_key'],
      openai: ['openai', 'openai_api_key'],
      gemini: ['gemini', 'gemini_api_key', 'google_api_key'],
      kimi: ['kimi', 'moonshot', 'moonshot_api_key'],
      qwen: ['qwen', 'dashscope', 'dashscope_api_key']
    };
    for (const [id, aliases] of Object.entries(envAliases)) {
      if (providers[id] && !providers[id].apiKey) {
        for (const a of aliases) {
          if (envKeys[a]) {
            providers[id].apiKey = envKeys[a];
            providers[id].fromEnv = true;
            break;
          }
        }
      }
    }

    // Determine activeProvider
    let activeProvider = rawObj.activeProvider || '';
    if (!activeProvider) {
      if (rawObj.provider && rawObj.apiKey && providers[rawObj.provider]) {
        activeProvider = rawObj.provider;
        providers[activeProvider].apiKey = rawObj.apiKey;
        if (rawObj.baseUrl) providers[activeProvider].baseUrl = rawObj.baseUrl;
        if (rawObj.model) providers[activeProvider].model = rawObj.model;
      } else if (providers.deepseek?.apiKey) {
        activeProvider = 'deepseek';
      } else {
        const firstReady = Object.entries(providers).find(([, p]) => Boolean(p.apiKey));
        activeProvider = firstReady ? firstReady[0] : (rawObj.provider || 'openai');
      }
    }
    if (!providers[activeProvider]) {
      activeProvider = 'openai';
    }
    const activeProfile = providers[activeProvider];

    const merged = {
      activeProvider,
      provider: activeProfile.type || activeProvider,
      baseUrl: activeProfile.baseUrl || '',
      apiKey: activeProfile.apiKey || '',
      model: activeProfile.model || '',
      systemPrompt: rawObj.systemPrompt || DEFAULT_SYSTEM_PROMPT,
      providers,
      capabilities: {}
    };

    for (const slot of CAPABILITY_SLOTS) {
      merged.capabilities[slot] = {
        ...capDefaults[slot],
        ...(rawObj.capabilities?.[slot] || {})
      };
    }

    return merged;
  }

  async function saveConfig(patch = {}) {
    const current = await readConfig();
    const providers = { ...current.providers };

    if (patch.providers && typeof patch.providers === 'object') {
      for (const [id, val] of Object.entries(patch.providers)) {
        if (!val || typeof val !== 'object') continue;
        const prev = providers[id] || { label: id, type: 'openai', baseUrl: '', apiKey: '', model: '' };
        const incomingKey = val.apiKey !== undefined ? String(val.apiKey).trim() : undefined;
        const nextKey = incomingKey !== undefined && !isMaskedSecret(incomingKey) ? incomingKey : prev.apiKey;
        providers[id] = {
          ...prev,
          ...val,
          apiKey: nextKey
        };
      }
    }

    const activeProvider = patch.activeProvider !== undefined
      ? String(patch.activeProvider)
      : (patch.provider && providers[patch.provider] ? String(patch.provider) : current.activeProvider);

    // If top-level fields were edited for the active provider, sync into providers[activeProvider]
    if (providers[activeProvider]) {
      if (patch.provider !== undefined && ['openai', 'gemini', 'ollama'].includes(patch.provider)) {
        providers[activeProvider].type = patch.provider;
      }
      if (patch.baseUrl !== undefined) providers[activeProvider].baseUrl = String(patch.baseUrl).trim();
      if (patch.apiKey !== undefined && !isMaskedSecret(patch.apiKey)) {
        providers[activeProvider].apiKey = String(patch.apiKey).trim();
        delete providers[activeProvider].fromEnv;
      }
      if (patch.model !== undefined) providers[activeProvider].model = String(patch.model).trim();
    }

    const activeProfile = providers[activeProvider] || { type: 'openai', baseUrl: '', apiKey: '', model: '' };
    const next = {
      activeProvider,
      provider: activeProfile.type || 'openai',
      baseUrl: activeProfile.baseUrl || '',
      apiKey: activeProfile.apiKey || '',
      model: activeProfile.model || '',
      systemPrompt: patch.systemPrompt !== undefined ? String(patch.systemPrompt) : current.systemPrompt,
      providers,
      capabilities: { ...current.capabilities }
    };

    if (patch.capabilities && typeof patch.capabilities === 'object') {
      for (const slot of CAPABILITY_SLOTS) {
        if (patch.capabilities[slot] && typeof patch.capabilities[slot] === 'object') {
          next.capabilities[slot] = {
            ...next.capabilities[slot],
            ...patch.capabilities[slot]
          };
        }
      }
    }

    await fs.writeFile(configPath, JSON.stringify(next, null, 2), 'utf-8');
    return await readConfig();
  }

  function resolveSlotConfig(cfg, capability) {
    const slot = cfg.capabilities?.[capability] || {};
    if (slot.mode === 'inherit' || !slot.provider) {
      return {
        provider: cfg.provider,
        baseUrl: cfg.baseUrl,
        apiKey: cfg.apiKey,
        model: cfg.model,
        systemPrompt: cfg.systemPrompt,
        toolId: slot.toolId || ''
      };
    }
    return {
      provider: slot.provider,
      baseUrl: slot.baseUrl || cfg.baseUrl || '',
      apiKey: slot.apiKey || cfg.apiKey || '',
      model: slot.model || cfg.model || '',
      systemPrompt: cfg.systemPrompt,
      toolId: slot.toolId || ''
    };
  }

  async function getPublicSummary() {
    const cfg = await readConfig();
    const llmReady = cfg.provider === 'ollama' || Boolean(cfg.apiKey);
    const caps = {};
    for (const slot of CAPABILITY_SLOTS) {
      const c = cfg.capabilities[slot];
      const adapters = Array.from(customAdapters.get(slot)?.keys() || []);
      const resolved = resolveSlotConfig(cfg, slot);
      const ready =
        slot === 'llm' || slot === 'vision'
          ? resolved.provider === 'ollama' || Boolean(resolved.apiKey)
          : Boolean(c.enabled && (adapters.length > 0 || c.toolId || resolved.apiKey));
      caps[slot] = {
        label: c.label,
        enabled: Boolean(c.enabled),
        mode: c.mode,
        provider: resolved.provider || c.provider || '',
        model: resolved.model || c.model || '',
        toolId: c.toolId || '',
        adapters,
        ready
      };
    }
    return {
      activeProvider: cfg.activeProvider,
      provider: cfg.provider,
      model: cfg.model,
      configured: llmReady,
      providers: Object.fromEntries(
        Object.entries(cfg.providers || {}).map(([id, p]) => [
          id,
          { label: p.label || id, type: p.type || 'openai', model: p.model || '', configured: p.type === 'ollama' || Boolean(p.apiKey) }
        ])
      ),
      capabilities: caps
    };
  }

  function registerAdapter(capability, name, handler) {
    if (!customAdapters.has(capability)) {
      customAdapters.set(capability, new Map());
    }
    customAdapters.get(capability).set(name, handler);
  }

  async function callTextOrVision(resolved, { systemPrompt, history = [], userMessage, images = [], jsonMode = false }) {
    const provider = resolved.provider || 'openai';
    if (provider !== 'ollama' && !resolved.apiKey) {
      throw new Error('尚未配置 AI API Key，请点击「⚙️ AI 设置」填写，或使用「📋 复制 Agent 上下文」。');
    }

    const sysText = systemPrompt || resolved.systemPrompt || DEFAULT_SYSTEM_PROMPT;

    if (provider === 'gemini') {
      const model = resolved.model || 'gemini-2.5-flash';
      const base = (resolved.baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
      const url = `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(resolved.apiKey)}`;
      const userParts = [{ text: userMessage }];
      for (const img of images) {
        if (img?.base64) {
          userParts.push({
            inlineData: {
              mimeType: img.mimeType || 'image/jpeg',
              data: img.base64
            }
          });
        }
      }
      const contents = [
        ...history.slice(-16).map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }]
        })),
        { role: 'user', parts: userParts }
      ];
      const body = {
        systemInstruction: { parts: [{ text: sysText }] },
        contents
      };
      if (jsonMode) {
        body.generationConfig = { responseMimeType: 'application/json' };
      }
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error?.message || `Gemini API 错误 (${resp.status})`);
      return data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '（无回复内容）';
    }

    if (provider === 'ollama') {
      const base = (resolved.baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '');
      const userMsg = { role: 'user', content: userMessage };
      if (images.length) {
        userMsg.images = images.map((img) => img.base64).filter(Boolean);
      }
      const messages = [
        { role: 'system', content: sysText },
        ...history.slice(-16).map((m) => ({ role: m.role, content: m.content })),
        userMsg
      ];
      const payload = {
        model: resolved.model || 'qwen2.5:7b',
        messages,
        stream: false
      };
      if (jsonMode) payload.format = 'json';
      const resp = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || `Ollama 错误 (${resp.status})`);
      return data?.message?.content || '（无回复内容）';
    }

    // OpenAI-compatible
    const base = (resolved.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const userContent = images.length
      ? [
          { type: 'text', text: userMessage },
          ...images
            .filter((img) => img?.base64 || img?.url)
            .map((img) => ({
              type: 'image_url',
              image_url: {
                url: img.url || `data:${img.mimeType || 'image/jpeg'};base64,${img.base64}`
              }
            }))
        ]
      : userMessage;

    const messages = [
      { role: 'system', content: sysText },
      ...history.slice(-16).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: userContent }
    ];
    const payload = {
      model: resolved.model || 'gpt-4o-mini',
      messages
    };
    if (jsonMode) {
      payload.response_format = { type: 'json_object' };
    }
    const resp = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${resolved.apiKey}`
      },
      body: JSON.stringify(payload)
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error?.message || `API 错误 (${resp.status})`);
    return data?.choices?.[0]?.message?.content || '（无回复内容）';
  }

  async function callChat(config, systemContext, history, userMessage) {
    const cfg = config || (await readConfig());
    const resolved = resolveSlotConfig(cfg, 'llm');
    const started = Date.now();
    try {
      const text = await callTextOrVision(resolved, {
        systemPrompt: `${cfg.systemPrompt || DEFAULT_SYSTEM_PROMPT}\n\n以下是当前工作台任务的实时上下文：\n${systemContext}`,
        history,
        userMessage
      });
      pushLog({ capability: 'llm.chat', provider: resolved.provider, model: resolved.model, ms: Date.now() - started, ok: true });
      return text;
    } catch (err) {
      pushLog({ capability: 'llm.chat', provider: resolved.provider, model: resolved.model, ms: Date.now() - started, ok: false, error: err.message });
      throw err;
    }
  }

  async function invoke(capability, payload = {}, opts = {}) {
    const started = Date.now();
    const cfg = await readConfig();
    const baseCap = String(capability || 'llm').split('.')[0];
    const adapterName = opts.adapter || '';

    // 1. Check plugin-registered adapters first if requested or for non-built-in capabilities
    const reg = customAdapters.get(capability) || customAdapters.get(baseCap);
    if (reg && (adapterName || (baseCap !== 'llm' && baseCap !== 'vision'))) {
      const handler = adapterName ? reg.get(adapterName) : reg.values().next().value;
      if (handler) {
        try {
          const out = await handler(payload, { config: resolveSlotConfig(cfg, baseCap), fullConfig: cfg, opts });
          pushLog({ capability, provider: adapterName || 'plugin-adapter', ms: Date.now() - started, ok: true });
          return out;
        } catch (err) {
          pushLog({ capability, provider: adapterName || 'plugin-adapter', ms: Date.now() - started, ok: false, error: err.message });
          throw err;
        }
      }
    }

    // 2. Built-in llm / vision capabilities
    if (baseCap === 'llm' || baseCap === 'vision') {
      const resolved = resolveSlotConfig(cfg, baseCap);
      try {
        const text = await callTextOrVision(resolved, {
          systemPrompt: payload.systemPrompt || cfg.systemPrompt,
          history: payload.history || [],
          userMessage: payload.prompt || payload.userMessage || '',
          images: payload.images || [],
          jsonMode: Boolean(payload.jsonMode || capability === 'llm.structured')
        });
        pushLog({ capability, provider: resolved.provider, model: resolved.model, ms: Date.now() - started, ok: true });
        return { text, provider: resolved.provider, model: resolved.model };
      } catch (err) {
        pushLog({ capability, provider: resolved.provider, model: resolved.model, ms: Date.now() - started, ok: false, error: err.message });
        throw err;
      }
    }

    throw new Error(`AI 能力「${capability}」尚未注册适配器。请在对应插件接入本机工具或在 AI 设置中配置。`);
  }

  async function listModels({ profileId, provider, baseUrl, apiKey } = {}) {
    const cfg = await readConfig();
    const profile = profileId && cfg.providers?.[profileId] ? cfg.providers[profileId] : null;
    const p = provider || profile?.type || cfg.provider || 'openai';
    const base = String(baseUrl || profile?.baseUrl || cfg.baseUrl || '').replace(/\/+$/, '');
    const rawIncomingKey = apiKey !== undefined ? String(apiKey).trim() : '';
    const key = rawIncomingKey && !isMaskedSecret(rawIncomingKey)
      ? rawIncomingKey
      : String(profile?.apiKey || cfg.apiKey || '').trim();

    if (p === 'ollama') {
      const target = `${base || 'http://127.0.0.1:11434'}/api/tags`;
      const resp = await fetch(target, { signal: AbortSignal.timeout(8000) });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || `Ollama 查询失败 (${resp.status})`);
      return (data?.models || []).map((m) => m.name).filter(Boolean);
    }

    if (!key) throw new Error('请先填写 API Key 再拉取模型列表');

    if (p === 'gemini') {
      const target = `${base || 'https://generativelanguage.googleapis.com/v1beta'}/models?key=${encodeURIComponent(key)}`;
      const resp = await fetch(target, { signal: AbortSignal.timeout(10000) });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error?.message || `Gemini 查询失败 (${resp.status})`);
      return (data?.models || [])
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter(Boolean);
    }

    // OpenAI-compatible protocol (/v1/models)
    const target = `${base || 'https://api.openai.com/v1'}/models`;
    const resp = await fetch(target, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10000)
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data?.error?.message || `模型列表查询失败 (${resp.status})`);
    return (data?.data || [])
      .map((m) => m.id)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
  }

  function redactConfig(cfg) {
    const providers = {};
    for (const [id, p] of Object.entries(cfg.providers || {})) {
      providers[id] = {
        ...p,
        hasKey: Boolean(p.apiKey),
        apiKey: maskSecret(p.apiKey)
      };
    }
    return {
      ...cfg,
      hasKey: Boolean(cfg.apiKey),
      apiKey: maskSecret(cfg.apiKey),
      providers
    };
  }

  return {
    CAPABILITY_SLOTS,
    readConfig,
    redactConfig,
    saveConfig,
    getPublicSummary,
    registerAdapter,
    callChat,
    invoke,
    listModels,
    getRecentLogs: () => callLogs.slice()
  };
}
