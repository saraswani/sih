/**
 * PrivacyShield - Local Named Entity Recognition (NER) Web Worker
 * 
 * Runs client-side token classification using Transformers.js (@xenova/transformers)
 * to detect PERSON, LOCATION, and ORGANIZATION entities without sending text to any server.
 * Models are cached locally in IndexedDB / browser cache.
 */

// Configure environment for Transformers.js in Web Worker
let pipeline = null;
let env = null;
let isModelReady = false;
let isModelLoading = false;
let activeBackend = 'heuristic';
const MODEL_NAME = 'Xenova/bert-base-NER';

/**
 * Heuristic fallback entity recognizer (runs instantly if ONNX model is still downloading)
 */
function heuristicNER(text) {
  const entities = [];

  // Common Indian & Global Name Titles
  const nameRegex = /\b(?:Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Shri|Smt\.)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3})\b/g;
  let match;
  while ((match = nameRegex.exec(text)) !== null) {
    entities.push({
      type: 'PERSON',
      value: match[0],
      startIndex: match.index,
      endIndex: match.index + match[0].length,
      score: 0.90,
      source: 'heuristic'
    });
  }

  // Major Indian & Global Cities / States
  const locRegex = /\b(?:New Delhi|Mumbai|Bangalore|Bengaluru|Hyderabad|Chennai|Kolkata|Pune|Ahmedabad|Jaipur|Surat|Lucknow|Kanpur|Nagpur|Indore|Thane|Bhopal|Visakhapatnam|Patna|Vadodara|Ghaziabad|Ludhiana|Agra|Nashik|Faridabad|Meerut|Rajkot|Varanasi|Srinagar|Aurangabad|Dhanbad|Amritsar|Navi Mumbai|Allahabad|Ranchi|Howrah|Coimbatore|Jabalpur|Gwalior|Vijayawada|Jodhpur|Madurai|Raipur|Kota|Guwahati|Chandigarh|Solapur|Hubli|Dharwad|Bareilly|Moradabad|Mysore|Gurgaon|Gurugram|Noida|Jalandhar|Tiruchirappalli|Bhubaneswar|Salem|Warangal|Guntur|Dehradun|Ujjain|California|New York|London|Tokyo|Singapore|Paris|Germany|India|United States|Australia|Canada|Dubai)\b/gi;
  while ((match = locRegex.exec(text)) !== null) {
    entities.push({
      type: 'LOCATION',
      value: match[0],
      startIndex: match.index,
      endIndex: match.index + match[0].length,
      score: 0.92,
      source: 'heuristic'
    });
  }

  // Common Organizations / Companies / Universities
  const orgRegex = /\b(?:Tata Consultancy Services|TCS|Infosys|Wipro|HCL Technologies|Reliance Industries|Tata Motors|Larsen & Toubro|L&T|HDFC Bank|ICICI Bank|State Bank of India|SBI|Axis Bank|Kotak Mahindra|Bharti Airtel|ITC Limited|Google|Microsoft|Apple|Amazon|Meta|Anthropic|OpenAI|IIT Bombay|IIT Delhi|IIT Madras|IIT Kharagpur|IIT Roorkee|IIT Kanpur|IIM Ahmedabad|IIM Bangalore|IIM Calcutta|AIIMS|ISRO|DRDO)\b/gi;
  while ((match = orgRegex.exec(text)) !== null) {
    entities.push({
      type: 'ORGANIZATION',
      value: match[0],
      startIndex: match.index,
      endIndex: match.index + match[0].length,
      score: 0.95,
      source: 'heuristic'
    });
  }

  return entities;
}

/**
 * Probes browser environment for WebGPU hardware acceleration support
 */
async function isWebGPUSupported() {
  if (typeof navigator !== 'undefined' && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      return !!adapter;
    } catch (_) {
      return false;
    }
  }
  return false;
}

/**
 * Initializes the Transformers.js pipeline with WebGPU -> WASM fallback
 */
async function loadNERModel() {
  if (isModelReady) return;
  if (isModelLoading) return;

  isModelLoading = true;

  try {
    self.postMessage({
      type: 'STATUS',
      status: 'loading',
      progress: 5,
      message: 'Initializing local ONNX runtime environment...'
    });

    // Dynamically import local Transformers.js bundle in Web Worker context
    const transformers = await import('./transformers.min.js');
    pipeline = transformers.pipeline;
    env = transformers.env;

    // Enable browser caching
    if (env) {
      env.useBrowserCache = true;
      env.allowLocalModels = false;
    }

    // Step 1: Probe and attempt WebGPU hardware acceleration first
    const hasWebGPU = await isWebGPUSupported();
    let classifier = null;

    if (hasWebGPU && env?.backends?.onnx) {
      try {
        console.log('[PrivacyShield NER Worker] WebGPU hardware support detected. Attempting WebGPU EP configuration...');
        env.backends.onnx.executionProviders = ['webgpu'];

        self.postMessage({
          type: 'STATUS',
          status: 'loading',
          progress: 25,
          backend: 'webgpu',
          message: 'Initializing WebGPU accelerated ONNX BERT NER pipeline...'
        });

        classifier = await pipeline('token-classification', MODEL_NAME, {
          quantized: true,
          device: 'webgpu',
          progress_callback: (p) => {
            if (p.status === 'progress') {
              const pct = Math.round((p.loaded / p.total) * 100);
              self.postMessage({
                type: 'PROGRESS',
                progress: pct,
                backend: 'webgpu',
                file: p.file,
                message: `Downloading model weights for WebGPU (${pct}%)...`
              });
            }
          }
        });

        activeBackend = 'webgpu';
        console.log('[PrivacyShield NER Worker] Active execution backend: WebGPU (Hardware Accelerated)');
      } catch (webgpuErr) {
        console.warn('[PrivacyShield NER Worker] WebGPU initialization failed, gracefully falling back to WASM:', webgpuErr);
        classifier = null;
      }
    }

    // Step 2: Fallback to WASM backend if WebGPU is unavailable or errored
    if (!classifier) {
      if (env?.backends?.onnx) {
        env.backends.onnx.executionProviders = ['wasm'];
        if (env.backends.onnx.wasm) {
          env.backends.onnx.wasm.numThreads = 1;
        }
      }

      self.postMessage({
        type: 'STATUS',
        status: 'loading',
        progress: 35,
        backend: 'wasm',
        message: 'Loading quantized BERT NER weights (WASM backend)...'
      });

      classifier = await pipeline('token-classification', MODEL_NAME, {
        quantized: true,
        progress_callback: (p) => {
          if (p.status === 'progress') {
            const pct = Math.round((p.loaded / p.total) * 100);
            self.postMessage({
              type: 'PROGRESS',
              progress: pct,
              backend: 'wasm',
              file: p.file,
              message: `Downloading model weights (${pct}%)...`
            });
          }
        }
      });

      activeBackend = 'wasm';
      console.log('[PrivacyShield NER Worker] Active execution backend: WASM (CPU Fallback)');
    }

    self.nerClassifier = classifier;
    isModelReady = true;
    isModelLoading = false;

    self.postMessage({
      type: 'STATUS',
      status: 'ready',
      progress: 100,
      backend: activeBackend,
      message: `Local NER model ready [Backend: ${activeBackend.toUpperCase()}] (Cached in IndexedDB)`
    });
  } catch (err) {
    console.warn('[PrivacyShield NER Worker] Transformers.js loading fallback:', err);
    isModelLoading = false;
    activeBackend = 'heuristic';
    // Notify UI that fallback heuristic mode is active
    self.postMessage({
      type: 'STATUS',
      status: 'fallback_ready',
      progress: 100,
      backend: 'heuristic',
      message: 'Fast Heuristic NER Active (Model offline)'
    });
  }
}

/**
 * Merge raw subword / consecutive B-tag and I-tag NER tokens into cohesive entity spans
 */
function mergeNERTokens(rawTokens, originalText) {
  if (!rawTokens || rawTokens.length === 0) return [];

  const entities = [];
  let current = null;

  for (const item of rawTokens) {
    const rawTag = item.entity || item.label || '';
    const cleanType = rawTag.replace(/^[BI]-/, ''); // PER, LOC, ORG, MISC

    // Standardize entity labels
    let type = 'PERSON';
    if (cleanType.includes('PER')) type = 'PERSON';
    else if (cleanType.includes('LOC')) type = 'LOCATION';
    else if (cleanType.includes('ORG')) type = 'ORGANIZATION';
    else if (cleanType.includes('MISC')) type = 'MISC';

    const word = item.word;
    const isSubword = word.startsWith('##');
    const cleanWord = isSubword ? word.slice(2) : word;
    const isStart = rawTag.startsWith('B-') || !current || current.type !== type;

    if (isStart && !isSubword) {
      if (current) entities.push(current);
      current = {
        type: type,
        value: cleanWord,
        startIndex: item.start !== undefined ? item.start : -1,
        endIndex: item.end !== undefined ? item.end : -1,
        score: item.score
      };
    } else if (current) {
      if (isSubword) {
        current.value += cleanWord;
      } else {
        current.value += ' ' + cleanWord;
      }
      if (item.end !== undefined) current.endIndex = item.end;
      current.score = Math.min(current.score, item.score);
    }
  }

  if (current) entities.push(current);

  // Exact span index alignment if token start/end were approximate
  return entities.map(ent => {
    if (ent.startIndex === -1 || ent.endIndex === -1) {
      const idx = originalText.indexOf(ent.value);
      if (idx !== -1) {
        ent.startIndex = idx;
        ent.endIndex = idx + ent.value.length;
      }
    }
    return ent;
  }).filter(ent => ent.startIndex !== -1 && ent.value.trim().length > 1);
}

/**
 * Process text for NER
 */
async function processNER(text, id) {
  const heuristics = heuristicNER(text);

  if (!self.nerClassifier) {
    // Return heuristics immediately if ONNX is not yet loaded
    self.postMessage({
      type: 'NER_RESULT',
      id: id,
      entities: heuristics,
      isModelReady: isModelReady,
      backend: activeBackend
    });
    return;
  }

  try {
    const rawTokens = await self.nerClassifier(text, { ignore_labels: ['O'] });
    const modelEntities = mergeNERTokens(rawTokens, text);

    // Merge model results with heuristics, avoiding duplicates
    const combined = [...modelEntities];
    for (const h of heuristics) {
      const overlaps = combined.some(m => 
        (h.startIndex >= m.startIndex && h.startIndex < m.endIndex) ||
        (h.endIndex > m.startIndex && h.endIndex <= m.endIndex)
      );
      if (!overlaps) {
        combined.push(h);
      }
    }

    self.postMessage({
      type: 'NER_RESULT',
      id: id,
      entities: combined,
      isModelReady: true,
      backend: activeBackend
    });
  } catch (error) {
    console.error('[PrivacyShield NER Worker Error]:', error);
    self.postMessage({
      type: 'NER_RESULT',
      id: id,
      entities: heuristics,
      error: error.message,
      backend: activeBackend
    });
  }
}

// Listen for messages from popup or background script
self.onmessage = async (e) => {
  const { action, text, id } = e.data;

  switch (action) {
    case 'INIT':
      await loadNERModel();
      break;

    case 'RUN_NER':
      if (!isModelReady && !isModelLoading) {
        loadNERModel(); // lazy initialize in background
      }
      await processNER(text, id);
      break;

    case 'PING':
      self.postMessage({ type: 'PONG', isModelReady, backend: activeBackend });
      break;

    default:
      console.warn('Unknown worker action:', action);
  }
};

// Start initial load on worker instantiation
loadNERModel();
