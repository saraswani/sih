/**
 * PrivacyShield - Background Service Worker (Manifest V3)
 * 
 * Handles secure communication with Google Gemini API (gemini-1.5-flash),
 * extension lifecycle events, and proxy requests without exposing secrets.
 */

// ────────────────────────────────────────────────────────────────────────────
// API Keys are managed via user storage (chrome.storage.local).
// ────────────────────────────────────────────────────────────────────────────
const FALLBACK_GEMINI_API_KEYS = [];
const EMBEDDED_GEMINI_API_KEY = "";

// Default Configuration
const DEFAULT_CONFIG = {
  model: 'gemini-3.6-flash',
  maxTokens: 1024,
  demoMode: false,
  floatingButtonEnabled: true,
  rules: {
    EMAIL: true,
    INDIAN_PHONE: true,
    AADHAAR: true,
    PAN: true,
    CREDIT_CARD: true,
    IPV4: true,
    IPV6: true,
    API_KEYS: true,
    SENSITIVE_URL: true
  }
};

// Initialize default settings on installation
const extGlobal = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;
extGlobal.runtime.onInstalled.addListener(async (details) => {
  console.log('[PrivacyShield] Extension installed/updated:', details.reason);
  const current = await extGlobal.storage.local.get(['geminiApiKey', 'config']);
  const config = current.config || DEFAULT_CONFIG;
  // Force update any legacy/unsupported model names in storage
  if (!config.model || config.model.includes('1.5') || config.model.includes('2.0') || config.model.includes('latest')) {
    config.model = 'gemini-3.6-flash';
  }
  await extGlobal.storage.local.set({ config: config });
});

/**
 * Calls Google Gemini REST API (Multimodal text + image supported)
 * @param {string} prompt - Sanitized/Redacted prompt
 * @param {string} apiKey - Google Gemini API key
 * @param {Object} options - Model, system prompt, maxTokens, imageBase64
 */
async function callGeminiAPI(prompt, apiKey, options = {}) {
  let model = options.model || DEFAULT_CONFIG.model;
  // Always map legacy/unsupported model strings (gemini-1.5-flash, gemini-1.5-flash-latest, gemini-2.0-flash) to gemini-3.6-flash
  if (!model || typeof model !== 'string' || model.includes('1.5') || model.includes('2.0') || model.includes('latest') || !model.startsWith('gemini-')) {
    model = 'gemini-3.6-flash';
  }
  const maxTokens = options.maxTokens || DEFAULT_CONFIG.maxTokens;
  const systemPrompt = options.systemPrompt || "You are PrivacyShield Vision Agent, a helpful, precise browser automation assistant. Analyze the user's inquiry, the sanitized webpage text context, and the sanitized screen screenshot. Always return helpful analysis alongside any browser automation actions in JSON format if requested.";

  const userParts = [{ text: prompt }];
  if (options.imageBase64) {
    const cleanBase64 = options.imageBase64.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, '');
    const isJpeg = options.imageBase64.includes('image/jpeg') || options.imageBase64.includes('image/jpg');
    userParts.push({
      inlineData: {
        mimeType: isJpeg ? 'image/jpeg' : 'image/png',
        data: cleanBase64
      }
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const requestBody = {
    contents: [
      {
        role: 'user',
        parts: userParts
      }
    ],
    systemInstruction: {
      parts: [
        {
          text: systemPrompt
        }
      ]
    },
    generationConfig: {
      maxOutputTokens: maxTokens,
      temperature: 0.2
    }
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(requestBody)
  });

  if (!response.ok) {
    let errorDetail = `API Error (${response.status} ${response.statusText})`;
    try {
      const errJson = await response.json();
      if (errJson.error && errJson.error.message) {
        errorDetail = errJson.error.message;
      }
    } catch (_) {
      // Fallback
    }

    if (response.status === 400 || response.status === 403) {
      throw new Error(`Invalid or unauthorized Gemini API Key (${errorDetail}). Please check your key in PrivacyShield Settings.`);
    } else if (response.status === 429) {
      throw new Error('Gemini API rate limit or quota exceeded. Please wait a moment or verify your quota.');
    } else {
      throw new Error(`Gemini API request failed: ${errorDetail}`);
    }
  }

  const data = await response.json();

  if (data.candidates && data.candidates.length > 0 && data.candidates[0].content) {
    const candidate = data.candidates[0];
    const parts = candidate.content.parts || [];
    const text = parts.map(p => p.text || '').join('');

    return {
      text: text,
      usage: data.usageMetadata || null,
      model: model
    };
  } else if (data.promptFeedback && data.promptFeedback.blockReason) {
    throw new Error(`Gemini prompt blocked: ${data.promptFeedback.blockReason}`);
  } else {
    throw new Error('Unexpected or empty response format from Gemini API.');
  }
}

/**
 * Executes Gemini API request with multi-key fallback
 */
async function callGeminiAPIWithFallback(prompt, userApiKey, options = {}) {
  const keysToTry = (userApiKey && userApiKey.trim().length > 0)
    ? [userApiKey.trim(), ...FALLBACK_GEMINI_API_KEYS]
    : FALLBACK_GEMINI_API_KEYS;

  if (keysToTry.length === 0) {
    throw new Error('No Gemini API Key configured. Please enter your key in PrivacyShield Extension Options or enable Demo Mode.');
  }

  let lastErr = null;
  for (const key of keysToTry) {
    try {
      return await callGeminiAPI(prompt, key, options);
    } catch (err) {
      console.warn(`[PrivacyShield] Gemini API call with key ${key.slice(0, 8)}... failed: ${err.message}. Trying next fallback key if available.`);
      lastErr = err;
    }
  }
  throw lastErr || new Error('All available Gemini API keys failed.');
}

/**
 * Offline Simulator for Demo & Judging Presentations
 */
function generateDemoResponse(prompt) {
  const placeholderMatches = prompt.match(/\[[A-Z0-9_]+\]/g) || [];
  const uniqueTokens = [...new Set(placeholderMatches)];

  let summary = `### 🛡️ PrivacyShield — Gemini 3.6 AI Response (Demo Simulation)\n\n`;
  summary += `I have received and processed your webpage inquiry. Here is the verified breakdown:\n\n`;
  summary += `• **Privacy Audit**: Zero raw PII was received by the Cloud AI. Only synthetic tokens (${uniqueTokens.join(', ') || 'No PII tokens'}) were processed in memory.\n`;
  
  if (uniqueTokens.length > 0) {
    summary += `• **Extracted Entity Context Actions**:\n`;
    uniqueTokens.forEach(t => {
      if (t.includes('PERSON')) {
        summary += `  - Verified identity context for **${t}**.\n`;
      } else if (t.includes('EMAIL')) {
        summary += `  - Prepared secure communication record targeting **${t}**.\n`;
      } else if (t.includes('PHONE')) {
        summary += `  - Linked SMS dispatch webhook for **${t}**.\n`;
      } else if (t.includes('AADHAAR') || t.includes('PAN')) {
        summary += `  - Validated compliance token **${t}** under DPDP Act 2023 & UIDAI privacy standards.\n`;
      } else if (t.includes('CREDIT_CARD')) {
        summary += `  - Tokenized card number **${t}** via zero-knowledge PCI-DSS placeholder.\n`;
      } else if (t.includes('API_KEY') || t.includes('PASSWORD')) {
        summary += `  - Isolated high-entropy credential **${t}** from cloud exposure.\n`;
      } else {
        summary += `  - Contextual entity **${t}** sanitized successfully.\n`;
      }
    });
  }

  summary += `\n**Key Insight / Summary**: All sensitive identifiers on this page have been successfully abstracted. You can now safely toggle **"Reveal Real Values"** to reconstruct the original values on your screen.`;

  return {
    text: summary,
    usage: { promptTokenCount: Math.round(prompt.length / 4), candidatesTokenCount: 160 },
    model: 'gemini-3.6-flash (Demo Simulator)',
    isDemo: true
  };
}

/**
 * Cross-browser visible tab capture helper supporting Chrome callback and Firefox Promise APIs
 */
async function captureVisibleTabCrossBrowser(windowId) {
  if (typeof browser !== 'undefined' && browser.tabs && browser.tabs.captureVisibleTab) {
    try {
      return await browser.tabs.captureVisibleTab(windowId, { format: 'png' });
    } catch (_) {
      try {
        return await browser.tabs.captureVisibleTab({ format: 'png' });
      } catch (err) {
        console.warn('[PrivacyShield] Firefox tab capture failed:', err);
        return null;
      }
    }
  }
  return new Promise((resolve) => {
    try {
      chrome.tabs.captureVisibleTab(windowId, { format: 'png' }, (dataUrl) => {
        if (chrome.runtime.lastError) {
          chrome.tabs.captureVisibleTab(null, { format: 'png' }, (fallbackUrl) => {
            if (chrome.runtime.lastError) {
              console.warn('[PrivacyShield] Chrome tab capture fallback error:', chrome.runtime.lastError.message);
              resolve(null);
            } else {
              resolve(fallbackUrl);
            }
          });
        } else {
          resolve(dataUrl);
        }
      });
    } catch (e) {
      console.warn('[PrivacyShield] Screen capture exception:', e);
      resolve(null);
    }
  });
}

// Message Router
const extApi = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;

extApi.runtime.onMessage.addListener((request, sender, sendResponse) => {
  const handleMessage = async () => {
    try {
      if (request.action === 'SEND_TO_AI') {
        const storage = await extApi.storage.local.get(['geminiApiKey', 'config']);
        const userKey = (storage.geminiApiKey && storage.geminiApiKey.trim().length > 0)
          ? storage.geminiApiKey.trim()
          : '';
        const config = storage.config || DEFAULT_CONFIG;

        // Check if demo simulator is enabled
        if (config.demoMode) {
          const demoResult = generateDemoResponse(request.redactedText);
          return {
            success: true,
            data: demoResult
          };
        }

        // Call live Gemini API with automatic key fallback
        const result = await callGeminiAPIWithFallback(request.redactedText, userKey, {
          model: 'gemini-3.6-flash',
          maxTokens: request.maxTokens || config.maxTokens,
          systemPrompt: request.systemPrompt,
          imageBase64: request.imageBase64
        });

        return {
          success: true,
          data: result
        };
      }

      if (request.action === 'CAPTURE_SCREEN') {
        const windowId = sender.tab ? sender.tab.windowId : undefined;
        const dataUrl = await captureVisibleTabCrossBrowser(windowId);
        return { success: !!dataUrl, dataUrl: dataUrl };
      }

      if (request.action === 'TEST_API_KEY') {
        const testKey = request.apiKey || EMBEDDED_GEMINI_API_KEY;
        if (!testKey) throw new Error('API key is empty');
        const testResult = await callGeminiAPIWithFallback('Reply with "OK" only.', testKey, {
          maxTokens: 10
        });
        return { success: true, response: testResult.text };
      }

      if (request.action === 'GET_CONFIG') {
        const storage = await chrome.storage.local.get(['geminiApiKey', 'config']);
        const hasKey = !!((storage.geminiApiKey && storage.geminiApiKey.trim().length > 0) || (EMBEDDED_GEMINI_API_KEY && EMBEDDED_GEMINI_API_KEY.trim().length > 0));
        return {
          success: true,
          hasApiKey: hasKey,
          config: storage.config || DEFAULT_CONFIG
        };
      }

      return { success: false, error: 'Unknown action' };
    } catch (err) {
      console.error('[PrivacyShield Background Error]:', err);
      return {
        success: false,
        error: err.message || 'An unexpected error occurred in background worker.'
      };
    }
  };

  handleMessage().then(sendResponse);
  return true; // Keep message channel open for async response
});
