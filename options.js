/**
 * PrivacyShield - Options & Settings Controller
 */

import { detectStructuredPII } from '../lib/piiDetector.js';
import { redactText } from '../lib/redactor.js';

// Predefined Sandbox Test Vectors
const SAMPLE_TESTS = {
  kyc: `Dear KYC Verification Officer,
Please process the application for Mr. Rahul Sharma.
- Aadhaar Number: 4321 8765 9876
- PAN Card: ABCDE1234F
- Contact Mobile: +91 98765 43210
- Email: rahul.sharma@example.com
- Resident Location: Bangalore, Karnataka, India.
Thank you for ensuring secure data compliance.`,

  dev: `CRITICAL SERVER ALERT:
Database credentials leaked on server 192.168.1.105.
- AWS Access Key: AKIAIOSFODNN7EXAMPLE
- GitHub Token: ghp_9876543210abcdef9876543210abcdef9876
- JWT Bearer Token: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IlJhaHVsIn0.dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk
Please revoke access immediately.`,

  payment: `Customer Checkout Summary:
Cardholder Name: Priya Patel
Payment Card: 4532 0150 1234 5678
Contact: +91-9123456789
Billing Email: priya.patel@gmail.com
Shipping to: Mumbai, Maharashtra.
Authorization Reference: AUTH-99214.`
};

// DOM References
const extApi = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;

const elements = {
  inputApiKey: document.getElementById('inputApiKey'),
  btnToggleApiKey: document.getElementById('btnToggleApiKey'),
  selectModel: document.getElementById('selectModel'),
  inputMaxTokens: document.getElementById('inputMaxTokens'),
  toggleDemoMode: document.getElementById('toggleDemoMode'),
  btnSaveApi: document.getElementById('btnSaveApi'),
  btnTestApi: document.getElementById('btnTestApi'),
  apiStatusMessage: document.getElementById('apiStatusMessage'),
  btnSaveRules: document.getElementById('btnSaveRules'),
  navItems: document.querySelectorAll('.nav-item'),
  contentSections: document.querySelectorAll('.content-section'),
  
  // Sandbox
  sandboxInput: document.getElementById('sandboxInput'),
  sandboxEntitiesList: document.getElementById('sandboxEntitiesList'),
  sandboxRedactedOutput: document.getElementById('sandboxRedactedOutput'),
  sandboxEntityCount: document.getElementById('sandboxEntityCount'),
  btnLoadSample1: document.getElementById('btnLoadSample1'),
  btnLoadSample2: document.getElementById('btnLoadSample2'),
  btnLoadSample3: document.getElementById('btnLoadSample3')
};

// ==========================================
// 1. Initialization & Settings Loading
// ==========================================

async function initializeOptions() {
  const data = await extApi.storage.local.get(['geminiApiKey', 'config']);
  const config = data.config || {};

  // Populate API fields
  if (data.geminiApiKey) {
    elements.inputApiKey.value = data.geminiApiKey;
  }
  if (config.model) {
    const validModel = (config.model.includes('1.5') || config.model.includes('2.0') || config.model.includes('latest')) ? 'gemini-3.6-flash' : config.model;
    elements.selectModel.value = validModel;
  }
  if (config.maxTokens) {
    elements.inputMaxTokens.value = config.maxTokens;
  }
  if (config.demoMode !== undefined) {
    elements.toggleDemoMode.checked = config.demoMode;
  }

  // Populate Rule Toggles
  if (config.rules) {
    for (const [ruleKey, isEnabled] of Object.entries(config.rules)) {
      const toggle = document.getElementById(`rule_${ruleKey}`);
      if (toggle) {
        toggle.checked = isEnabled;
      }
    }
  }

  // Bind Listeners
  bindEventListeners();

  // Load default sandbox sample
  loadSandboxSample('kyc');
}

// ==========================================
// 2. Event Handlers
// ==========================================

function bindEventListeners() {
  // Navigation Tabs
  elements.navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      elements.navItems.forEach(i => i.classList.remove('active'));
      elements.contentSections.forEach(s => s.classList.remove('active'));

      item.classList.add('active');
      const targetId = item.getAttribute('data-target');
      const targetSec = document.getElementById(targetId);
      if (targetSec) targetSec.classList.add('active');
    });
  });

  // Toggle API Key Visibility
  elements.btnToggleApiKey.addEventListener('click', () => {
    if (elements.inputApiKey.type === 'password') {
      elements.inputApiKey.type = 'text';
      elements.btnToggleApiKey.textContent = 'Hide';
    } else {
      elements.inputApiKey.type = 'password';
      elements.btnToggleApiKey.textContent = 'Show';
    }
  });

  // Save API Settings
  elements.btnSaveApi.addEventListener('click', saveApiSettings);

  // Test Connection
  elements.btnTestApi.addEventListener('click', testApiConnection);

  // Save Rules
  elements.btnSaveRules.addEventListener('click', saveDetectionRules);

  // Sandbox Input Live Updates
  elements.sandboxInput.addEventListener('input', runSandboxPipeline);
  elements.btnLoadSample1.addEventListener('click', () => loadSandboxSample('kyc'));
  elements.btnLoadSample2.addEventListener('click', () => loadSandboxSample('dev'));
  elements.btnLoadSample3.addEventListener('click', () => loadSandboxSample('payment'));
}

// ==========================================
// 3. API Settings & Connection Test
// ==========================================

async function saveApiSettings() {
  const apiKey = elements.inputApiKey.value.trim();
  const model = elements.selectModel.value;
  const maxTokens = parseInt(elements.inputMaxTokens.value, 10) || 1024;
  const demoMode = elements.toggleDemoMode.checked;

  const current = await extApi.storage.local.get(['config']);
  const config = current.config || {};
  config.model = model;
  config.maxTokens = maxTokens;
  config.demoMode = demoMode;

  await extApi.storage.local.set({
    geminiApiKey: apiKey,
    config: config
  });

  showStatusMessage('Google Gemini API Settings saved successfully.', 'success');
}

async function testApiConnection() {
  const apiKey = elements.inputApiKey.value.trim();
  const isDemo = elements.toggleDemoMode.checked;

  if (isDemo) {
    showStatusMessage('Demo Simulator Mode is ON. Simulated Gemini responses active for presentations.', 'success');
    return;
  }

  if (!apiKey) {
    showStatusMessage('Please enter a Google Gemini API key first.', 'error');
    return;
  }

  elements.btnTestApi.disabled = true;
  elements.btnTestApi.textContent = 'Testing...';

  try {
    const response = await extApi.runtime.sendMessage({
      action: 'TEST_API_KEY',
      apiKey: apiKey
    });

    elements.btnTestApi.disabled = false;
    elements.btnTestApi.textContent = 'Test Connection';

    if (response && response.success) {
      showStatusMessage('✓ Successfully connected to Google Gemini 2.0 API! Ready for secure AI requests.', 'success');
    } else {
      showStatusMessage(`Connection failed: ${response ? response.error : 'Unknown error'}`, 'error');
    }
  } catch (err) {
    elements.btnTestApi.disabled = false;
    elements.btnTestApi.textContent = 'Test Connection';
    showStatusMessage(`Error: ${err.message}`, 'error');
  }
}

async function saveDetectionRules() {
  const current = await extApi.storage.local.get(['config']);
  const config = current.config || {};
  if (!config.rules) config.rules = {};

  const ruleKeys = ['AADHAAR', 'PAN', 'CREDIT_CARD', 'INDIAN_PHONE', 'EMAIL', 'API_KEYS', 'IPV4'];
  for (const key of ruleKeys) {
    const toggle = document.getElementById(`rule_${key}`);
    if (toggle) {
      config.rules[key] = toggle.checked;
    }
  }

  await extApi.storage.local.set({ config: config });
  alert('Detection rules updated successfully!');
}

function showStatusMessage(text, type) {
  elements.apiStatusMessage.textContent = text;
  elements.apiStatusMessage.className = `status-msg ${type}`;
  elements.apiStatusMessage.classList.remove('hidden');

  setTimeout(() => {
    elements.apiStatusMessage.classList.add('hidden');
  }, 4500);
}

// ==========================================
// 4. Sandbox Logic
// ==========================================

function loadSandboxSample(type) {
  if (SAMPLE_TESTS[type]) {
    elements.sandboxInput.value = SAMPLE_TESTS[type];
    runSandboxPipeline();
  }
}

function runSandboxPipeline() {
  const text = elements.sandboxInput.value;
  if (!text || text.trim().length === 0) {
    elements.sandboxEntitiesList.innerHTML = '<span class="empty-hint">Type or click a sample to see detected items.</span>';
    elements.sandboxRedactedOutput.innerHTML = '<span class="empty-hint">Sanitized text preview will appear here.</span>';
    elements.sandboxEntityCount.textContent = '0 items';
    return;
  }

  // 1. Structured Pass
  const detections = detectStructuredPII(text);

  // 2. Redact
  const redacted = redactText(text, detections);

  // 3. Render Entities
  elements.sandboxEntityCount.textContent = `${redacted.detectedEntities.length} items`;
  elements.sandboxEntitiesList.innerHTML = '';

  if (redacted.detectedEntities.length === 0) {
    elements.sandboxEntitiesList.innerHTML = '<span class="empty-hint">No PII detected.</span>';
  } else {
    redacted.detectedEntities.forEach(ent => {
      const item = document.createElement('div');
      item.style.padding = '4px 0';
      item.style.borderBottom = '1px solid rgba(255,255,255,0.05)';
      item.innerHTML = `
        <span class="pill-${ent.type.toLowerCase()} pill-sm">${ent.type}</span>
        <strong style="margin: 0 4px; color: #f8fafc;">${escapeHtml(ent.value)}</strong>
        <span style="color: #38bdf8; font-family: monospace;">&rarr; ${ent.placeholder || ''}</span>
      `;
      elements.sandboxEntitiesList.appendChild(item);
    });
  }

  // 4. Render Redacted
  let escaped = escapeHtml(redacted.redactedText);
  escaped = escaped.replace(/(\[[A-Z0-9_]+\])/g, '<span class="token-highlight">$1</span>');
  elements.sandboxRedactedOutput.innerHTML = escaped;
}

function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

document.addEventListener('DOMContentLoaded', initializeOptions);
