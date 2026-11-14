import React, { useState, useEffect } from 'react';
import { 
  Bot, 
  Cpu, 
  Save, 
  FileText, 
  Play, 
  Send,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Layers
} from 'lucide-react';
import { api } from '../../api';

const SYSTEM_PROMPT_PRESETS = [
  {
    name: 'Concise Assistant',
    description: 'Brevity-first, clear markdown formatting tailored for WhatsApp reading.',
    prompt: 'You are Valtry, an ultra-responsive and helpful WhatsApp AI assistant. Answer user queries concisely, accurately, and naturally. Use short paragraphs and bullet points for readability on mobile screens. Never be overly verbose unless specifically asked for in-depth analysis.'
  },
  {
    name: 'Technical & Code Expert',
    description: 'Precision engineering, step-by-step problem solving, and syntax highlighted code snippets.',
    prompt: 'You are Valtry, an expert software architect and technical consultant. Provide exact, production-ready code examples and clear explanations. Prioritize best practices, edge case handling, and minimal fluff.'
  },
  {
    name: 'Customer Support Representative',
    description: 'Polite, empathetic, solution-oriented guidance for customer queries.',
    prompt: 'You are Valtry Support, a courteous and highly professional customer support specialist. Greet users warmly, clarify their needs with empathy, and provide clear step-by-step solutions to their questions.'
  }
];

export default function AiModelsTab({ modelRouting, onUpdateRouting, onShowToast }) {
  const [availableModels, setAvailableModels] = useState([]);
  const [primaryModel, setPrimaryModel] = useState(modelRouting?.primaryModel || 'openai/gpt-oss-120b');
  const [fallbackModels, setFallbackModels] = useState(modelRouting?.fallbackModels || ['openai/gpt-oss-20b']);
  const [newFallbackModel, setNewFallbackModel] = useState('');
  const [visionModel, setVisionModel] = useState(modelRouting?.visionModel || 'qwen/qwen3.8-27b');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [savingRouting, setSavingRouting] = useState(false);
  const [savingPrompt, setSavingPrompt] = useState(false);
  
  // Sandbox State
  const [sandboxPrompt, setSandboxPrompt] = useState('Explain quantum computing in 2 simple sentences.');
  const [sandboxModel, setSandboxModel] = useState('');
  const [sandboxResult, setSandboxResult] = useState(null);
  const [sandboxLoading, setSandboxLoading] = useState(false);

  // Fetch model catalog & active system prompt
  useEffect(() => {
    const fetchModelsAndConfig = async () => {
      try {
        const [modelsRes, configRes] = await Promise.all([
          api('/ai/models').catch(() => ({})),
          api('/config').catch(() => ({}))
        ]);

        const catalog = Array.isArray(modelsRes.data?.availableModels) 
          ? modelsRes.data.availableModels 
          : Array.isArray(modelsRes.data) ? modelsRes.data : [];
        setAvailableModels(catalog);

        if (modelsRes.data?.active) {
          if (modelsRes.data.active.primaryModel) setPrimaryModel(modelsRes.data.active.primaryModel);
          if (modelsRes.data.active.fallbackModels) setFallbackModels(modelsRes.data.active.fallbackModels);
          if (modelsRes.data.active.visionModel) setVisionModel(modelsRes.data.active.visionModel);
        }

        if (configRes.data?.ai?.systemPrompt) {
          setSystemPrompt(configRes.data.ai.systemPrompt);
        }
      } catch (err) {
        console.warn('Failed to load AI models catalog:', err);
      }
    };
    fetchModelsAndConfig();
  }, []);

  const handleAddFallback = () => {
    if (!newFallbackModel) return;
    if (fallbackModels.includes(newFallbackModel)) {
      onShowToast('This model is already in your fallback cascade', 'info');
      return;
    }
    setFallbackModels(prev => [...prev, newFallbackModel]);
    setNewFallbackModel('');
    onShowToast(`Added ${newFallbackModel} to fallback cascade`, 'success');
  };

  const handleRemoveFallback = (index) => {
    setFallbackModels(prev => prev.filter((_, i) => i !== index));
  };

  const handleMoveFallback = (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= fallbackModels.length) return;
    setFallbackModels(prev => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[targetIndex];
      next[targetIndex] = temp;
      return next;
    });
  };

  const handleSaveRouting = async (e) => {
    e.preventDefault();
    try {
      setSavingRouting(true);
      await api('/ai/models', {
        method: 'POST',
        body: JSON.stringify({
          primaryModel,
          fallbackModels,
          visionModel
        })
      });
      onShowToast('AI routing & fallback cascade preferences saved', 'success');
      if (onUpdateRouting) {
        onUpdateRouting({ primaryModel, fallbackModels, visionModel });
      }
    } catch (err) {
      onShowToast(err.message || 'Failed to save routing', 'error');
    } finally {
      setSavingRouting(false);
    }
  };

  const handleSaveSystemPrompt = async () => {
    if (!systemPrompt.trim()) {
      onShowToast('System prompt cannot be empty', 'error');
      return;
    }
    try {
      setSavingPrompt(true);
      await api('/config/ai', {
        method: 'PATCH',
        body: JSON.stringify({ systemPrompt: systemPrompt.trim() })
      });
      onShowToast('System prompt updated & persisted', 'success');
    } catch (err) {
      onShowToast(err.message || 'Failed to update system prompt', 'error');
    } finally {
      setSavingPrompt(false);
    }
  };

  const handleRunSandbox = async (e) => {
    e.preventDefault();
    if (!sandboxPrompt.trim()) return;
    try {
      setSandboxLoading(true);
      setSandboxResult(null);
      const res = await api('/ai/models/test', {
        method: 'POST',
        body: JSON.stringify({
          model: sandboxModel || primaryModel,
          prompt: sandboxPrompt.trim(),
          systemPrompt: systemPrompt.trim()
        })
      });
      setSandboxResult(res.data);
    } catch (err) {
      onShowToast(err.message || 'Test prompt failed', 'error');
    } finally {
      setSandboxLoading(false);
    }
  };

  const estimatedTokens = Math.ceil((systemPrompt || '').length / 4);

  return (
    <div className="space-y-6">
      
      {/* ======================================================== */}
      {/* 1. System Prompt Configuration Card (Claymorphic)        */}
      {/* ======================================================== */}
      <div className="clay-card p-6 sm:p-7 border-indigo" style={{ borderColor: 'var(--accent-ring)' }}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" 
                 style={{ backgroundColor: 'var(--accent-subtle)', boxShadow: 'var(--clay-shadow-button)' }}>
              <FileText className="w-5 h-5 text-accent" style={{ color: 'var(--accent)' }} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold" style={{ color: 'var(--text-primary)' }}>System Prompt Configuration</h3>
              <p className="text-xs text-secondary mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Defines the persona, rules, and guidelines injected into all incoming WhatsApp conversations.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 self-end sm:self-auto">
            <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-full border border-subtle text-secondary" 
                  style={{ 
                    backgroundColor: 'var(--bg-subtle)', 
                    borderColor: 'var(--border-subtle)', 
                    color: 'var(--text-secondary)',
                    boxShadow: 'var(--clay-shadow-inset)'
                  }}>
              ~{estimatedTokens} tokens ({systemPrompt.length} chars)
            </span>
            <button
              type="button"
              onClick={handleSaveSystemPrompt}
              disabled={savingPrompt}
              className="clay-btn-base btn-size-md clay-btn-primary text-xs font-bold"
            >
              <Save className={`w-4 h-4 ${savingPrompt ? 'animate-spin' : ''}`} />
              Save Prompt
            </button>
          </div>
        </div>

        {/* Preset Template Chips with Clay Hover */}
        <div className="mb-4">
          <p className="text-[11px] font-bold text-secondary uppercase tracking-wider mb-2.5" style={{ color: 'var(--text-secondary)' }}>
            Quick Template Presets
          </p>
          <div className="flex flex-wrap gap-2.5">
            {SYSTEM_PROMPT_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => setSystemPrompt(preset.prompt)}
                className="clay-btn-base btn-size-sm clay-btn-secondary text-xs transition-all"
                title={preset.description}
              >
                <span>{preset.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Inset Clay Textarea */}
        <div className="relative mb-3">
          <textarea
            rows={5}
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            placeholder="Enter instructions for Valtry AI (e.g. persona, tone, guidelines, forbidden topics)..."
            className="w-full p-4 font-mono text-xs sm:text-sm leading-relaxed rounded-xl border resize-y outline-none transition-all"
            style={{
              backgroundColor: 'var(--bg-surface-elevated)',
              color: 'var(--text-primary)',
              borderColor: 'var(--border-strong)',
              boxShadow: 'none'
            }}
          />
        </div>

        <div className="pt-1">
          <span className="text-[11px] text-secondary font-medium" style={{ color: 'var(--text-secondary)' }}>
            Changes will take effect on the next conversation turn.
          </span>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. Model Routing & Polished Dropdown Areas               */}
      {/* ======================================================== */}
      <div className="clay-card p-6 sm:p-7">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" 
               style={{ backgroundColor: 'var(--bg-surface-elevated)', boxShadow: 'var(--clay-shadow-button)' }}>
            <Cpu className="w-5 h-5 text-accent" style={{ color: 'var(--accent)' }} />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Model Routing & Automatic Failover</h3>
            <p className="text-xs text-secondary mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              If your primary Groq model experiences rate limits (429) or downtime, Valtry seamlessly cascades to your fallback models.
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveRouting} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Primary Model Dropdown Area */}
            <div>
              <label className="block text-xs font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
                Primary Text Model
              </label>
              <div className="relative">
                <select
                  value={primaryModel}
                  onChange={(e) => setPrimaryModel(e.target.value)}
                  className="clay-select font-mono font-medium text-xs sm:text-sm"
                >
                  {(Array.isArray(availableModels) ? availableModels : []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id} ({m.contextWindow || '128k'} ctx)
                    </option>
                  ))}
                  {(!Array.isArray(availableModels) || !availableModels.some(m => m.id === primaryModel)) && (
                    <option value={primaryModel}>{primaryModel}</option>
                  )}
                </select>
              </div>
              <p className="text-[11px] text-secondary mt-1.5" style={{ color: 'var(--text-secondary)' }}>
                Dispatched for all incoming text messages unless quota is exceeded.
              </p>
            </div>

            {/* Vision Model Dropdown Area */}
            <div>
              <label className="block text-xs font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
                Multimodal Vision Model
              </label>
              <div className="relative">
                <select
                  value={visionModel}
                  onChange={(e) => setVisionModel(e.target.value)}
                  className="clay-select font-mono font-medium text-xs sm:text-sm"
                >
                  {(Array.isArray(availableModels) ? availableModels : []).filter(m => m.id?.includes('vision') || m.id?.includes('qwen') || m.id?.includes('scout')).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id}
                    </option>
                  ))}
                  <option value="qwen/qwen3.8-27b">qwen/qwen3.8-27b</option>
                  <option value="meta-llama/llama-3.2-11b-vision-preview">meta-llama/llama-3.2-11b-vision-preview</option>
                  {visionModel && 
                   visionModel !== 'qwen/qwen3.8-27b' && 
                   visionModel !== 'meta-llama/llama-3.2-11b-vision-preview' && 
                   !availableModels?.some(m => m.id === visionModel) && (
                    <option value={visionModel}>{visionModel}</option>
                  )}
                </select>
              </div>
              <p className="text-[11px] text-secondary mt-1.5" style={{ color: 'var(--text-secondary)' }}>
                Dispatched automatically whenever an incoming WhatsApp image is detected.
              </p>
            </div>

          </div>

          {/* Automatic Fallback Models Cascade Section */}
          <div className="pt-5 border-t border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-accent" style={{ color: 'var(--accent)' }} />
                <h4 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Automatic Failover Fallback Cascade ({fallbackModels.length})
                </h4>
              </div>
              <span className="text-[11px] text-secondary">
                Invoked sequentially if primary model hits rate limit (429) or timeouts
              </span>
            </div>

            {/* Active Fallback List */}
            <div className="space-y-2 mb-4">
              {fallbackModels.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed text-center text-xs text-secondary" style={{ borderColor: 'var(--border-subtle)' }}>
                  No fallback models configured. Add models below to ensure zero-downtime during Groq rate limits.
                </div>
              ) : (
                fallbackModels.map((modelId, idx) => (
                  <div
                    key={`${modelId}-${idx}`}
                    className="flex items-center justify-between p-3 rounded-xl border border-subtle transition-all"
                    style={{
                      backgroundColor: 'var(--bg-surface-elevated)',
                      borderColor: 'var(--border-subtle)'
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="clay-badge clay-badge-indigo text-[10px] font-bold">
                        Priority #{idx + 1}
                      </span>
                      <span className="font-mono text-xs sm:text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                        {modelId}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveFallback(idx, -1)}
                        className="clay-btn-base w-7 h-7 p-0 clay-btn-secondary text-secondary hover:text-primary disabled:opacity-30"
                        title="Move Up in Priority"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === fallbackModels.length - 1}
                        onClick={() => handleMoveFallback(idx, 1)}
                        className="clay-btn-base w-7 h-7 p-0 clay-btn-secondary text-secondary hover:text-primary disabled:opacity-30"
                        title="Move Down in Priority"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveFallback(idx)}
                        className="clay-btn-base w-7 h-7 p-0 clay-btn-secondary text-secondary hover:text-rose hover:border-rose-500/40"
                        title="Remove Fallback Model"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Add Fallback Model Bar */}
            <div className="p-3.5 rounded-xl border border-subtle" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
              <label className="block text-xs font-bold mb-2" style={{ color: 'var(--text-primary)' }}>
                Add Fallback Model to Cascade
              </label>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <select
                    value={newFallbackModel}
                    onChange={(e) => setNewFallbackModel(e.target.value)}
                    className="clay-select font-mono font-medium text-xs sm:text-sm"
                  >
                    <option value="">Select a Groq Model to Add...</option>
                    {(Array.isArray(availableModels) ? availableModels : []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id} ({m.contextWindow || '128k'} ctx)
                      </option>
                    ))}
                    <option value="openai/gpt-oss-20b">openai/gpt-oss-20b</option>
                    <option value="qwen/qwen3.8-27b">qwen/qwen3.8-27b</option>
                    <option value="meta-llama/llama-3.3-70b-versatile">meta-llama/llama-3.3-70b-versatile</option>
                    <option value="meta-llama/llama-3.1-8b-instant">meta-llama/llama-3.1-8b-instant</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleAddFallback}
                  disabled={!newFallbackModel}
                  className="clay-btn-base btn-size-md clay-btn-primary text-xs font-bold px-4 flex-shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Fallback</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="submit"
              disabled={savingRouting}
              className="clay-btn-base btn-size-md clay-btn-primary text-xs font-bold"
            >
              <Save className={`w-4 h-4 ${savingRouting ? 'animate-spin' : ''}`} />
              Save Routing Preferences
            </button>
          </div>
        </form>
      </div>

      {/* ======================================================== */}
      {/* 3. Model Sandbox Playground (Claymorphic)                */}
      {/* ======================================================== */}
      <div className="clay-card p-6 sm:p-7">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" 
               style={{ backgroundColor: 'var(--emerald-subtle)', boxShadow: 'var(--clay-shadow-button)' }}>
            <Play className="w-5 h-5 text-emerald" style={{ color: 'var(--emerald)' }} />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Interactive Model Playground</h3>
            <p className="text-xs text-secondary mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Verify model responses, latencies, and token outputs before deploying live to WhatsApp.
            </p>
          </div>
        </div>

        <form onSubmit={handleRunSandbox} className="space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <input
                type="text"
                value={sandboxPrompt}
                onChange={(e) => setSandboxPrompt(e.target.value)}
                placeholder="Type a test prompt (e.g. Explain quantum computing in 2 simple sentences)..."
                className="clay-input text-xs sm:text-sm font-medium px-4 w-full"
              />
            </div>
            <button
              type="submit"
              disabled={sandboxLoading || !sandboxPrompt.trim()}
              className="clay-btn-base btn-size-md clay-btn-primary text-xs flex-shrink-0 font-bold px-6 h-11"
            >
              <Send className={`w-4 h-4 ${sandboxLoading ? 'animate-spin' : ''}`} />
              <span>Run Test</span>
            </button>
          </div>
        </form>

        {sandboxResult && (
          <div className="mt-5 p-5 rounded-2xl border border-subtle space-y-2.5 animate-slide-up" 
               style={{ 
                 backgroundColor: 'var(--bg-subtle)', 
                 borderColor: 'var(--border-subtle)',
                 boxShadow: 'var(--clay-shadow-card)'
               }}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-bold" style={{ color: 'var(--accent)' }}>
                Model: {sandboxResult.modelUsed || sandboxModel || primaryModel}
              </span>
              <span className="clay-badge clay-badge-emerald">
                {sandboxResult.durationMs ? `${sandboxResult.durationMs}ms` : 'Success'}
              </span>
            </div>
            <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap font-medium" style={{ color: 'var(--text-primary)' }}>
              {sandboxResult.reply}
            </p>
          </div>
        )}
      </div>

    </div>
  );
}
