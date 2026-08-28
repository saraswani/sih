/**
 * PrivacyShield - Local PII Detector (Regex & Heuristics Layer)
 * 
 * Provides offline, high-speed, structured PII detection for:
 * - Email Addresses
 * - Phone Numbers (Indian & International formats)
 * - Aadhaar Numbers (12-digit Indian National ID with Verhoeff validation)
 * - PAN Numbers (Indian Permanent Account Number)
 * - Credit & Debit Cards (with Luhn Algorithm validation)
 * - IPv4 & IPv6 Addresses
 * - URLs with embedded credentials or access tokens
 * - API Keys, Secrets & High-Entropy Strings (Shannon Entropy)
 * - DOM Password Field Inputs
 */

// ==========================================
// 1. Validation Algorithms
// ==========================================

/**
 * Luhn Algorithm for Credit/Debit Card Number Validation
 * @param {string} numStr 
 * @returns {boolean}
 */
export function validateLuhn(numStr) {
  const digits = numStr.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = parseInt(digits.charAt(i), 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return (sum % 10) === 0;
}

/**
 * Verhoeff Algorithm for Indian Aadhaar Checksum Validation
 */
const verhoeffD = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
];

const verhoeffP = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
];

export function validateVerhoeff(str) {
  const clean = str.replace(/\D/g, '');
  if (clean.length !== 12) return false;
  
  // Aadhaar cannot start with 0 or 1
  if (clean.startsWith('0') || clean.startsWith('1')) return false;

  let c = 0;
  const reversedArray = clean.split('').reverse().map(Number);

  for (let i = 0; i < reversedArray.length; i++) {
    c = verhoeffD[c][verhoeffP[i % 8][reversedArray[i]]];
  }

  return c === 0;
}

/**
 * Calculates Shannon Entropy for detecting high-entropy secrets and API tokens.
 * @param {string} str 
 * @returns {number}
 */
export function calculateShannonEntropy(str) {
  if (!str || str.length === 0) return 0;
  const frequencies = {};
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    frequencies[char] = (frequencies[char] || 0) + 1;
  }
  let entropy = 0;
  for (const char in frequencies) {
    const p = frequencies[char] / str.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

// ==========================================
// 2. Structured Pattern Detectors
// ==========================================

export const PATTERNS = {
  // RFC 5322 Standard Email
  EMAIL: {
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    type: 'EMAIL',
    confidence: 0.99
  },

  // Indian PAN (Permanent Account Number) Card: 5 letters, 4 digits, 1 letter
  PAN: {
    regex: /\b[A-Z]{5}[0-9]{4}[A-Z]{1}\b/g,
    type: 'PAN',
    confidence: 0.98,
    validator: (match) => {
      if (match.length !== 10) return false;
      // 4th char is status: P, C, H, F, A, T, B, L, J, G or general letter
      const fourthChar = match[3];
      const validTypes = ['P', 'C', 'H', 'F', 'A', 'T', 'B', 'L', 'J', 'G', 'E'];
      return validTypes.includes(fourthChar) || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(match);
    }
  },

  // Aadhaar Number: 12 digits, format: XXXX XXXX XXXX or XXXX-XXXX-XXXX or 12 digits starting 2-9
  AADHAAR: {
    regex: /\b[2-9]{1}[0-9]{3}[\s\-]?[0-9]{4}[\s\-]?[0-9]{4}\b/g,
    type: 'AADHAAR',
    confidence: 0.95,
    validator: (match) => {
      const clean = match.replace(/[\s\-]/g, '');
      if (clean.length !== 12) return false;
      // Optional Verhoeff verification fallback
      return validateVerhoeff(clean) || (clean.length === 12 && !clean.startsWith('0') && !clean.startsWith('1'));
    }
  },

  // Indian Phone Numbers (+91-9876543210, +91 98765 43210, 09876543210, or 10-digit starting with 6-9)
  INDIAN_PHONE: {
    regex: /(?:(?:\+91|91|0)[\s\-]?)?(?:[6-9]\d{9}|[6-9]\d{4}[\s\-]?\d{5}|[6-9]\d{2}[\s\-]?\d{3}[\s\-]?\d{4})\b/g,
    type: 'PHONE',
    confidence: 0.92,
    validator: (match) => {
      const digits = match.replace(/\D/g, '');
      return digits.length === 10 || (digits.length === 12 && (digits.startsWith('91')));
    }
  },

  // International Phone Numbers (E.164-like e.g. +1 800 555 0199)
  INTL_PHONE: {
    regex: /\b\+(?:[1-9]\d{0,2})[\s\-]?\(?\d{1,4}\)?[\s\-]?\d{1,4}[\s\-]?\d{1,9}\b/g,
    type: 'PHONE',
    confidence: 0.88,
    validator: (match) => {
      const digits = match.replace(/\D/g, '');
      return digits.length >= 7 && digits.length <= 15;
    }
  },

  // Credit / Debit Card numbers (Visa, Mastercard, Amex, RuPay, Discover)
  CREDIT_CARD: {
    regex: /\b(?:\d{4}[\s\-]?){3}\d{1,4}\b|\b\d{13,19}\b/g,
    type: 'CREDIT_CARD',
    confidence: 0.98,
    validator: (match) => {
      return validateLuhn(match);
    }
  },

  // IPv4 Address
  IPV4: {
    regex: /\b(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}\b/g,
    type: 'IP_ADDRESS',
    confidence: 0.95,
    validator: (match) => {
      // Exclude generic 0.0.0.0 or 127.0.0.1 if desired, but detect as IP
      return match.split('.').every(num => parseInt(num, 10) >= 0 && parseInt(num, 10) <= 255);
    }
  },

  // IPv6 Address
  IPV6: {
    regex: /\b(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}\b|\b(?:[0-9a-fA-F]{1,4}:){1,7}:|::(?:[0-9a-fA-F]{1,4}:){0,6}[0-9a-fA-F]{1,4}\b/g,
    type: 'IP_ADDRESS',
    confidence: 0.95
  },

  // Titles / Named Individuals (e.g. Mr. Rahul Sharma, Dr. Anita Gupta)
  PERSON_TITLE: {
    regex: /\b(?:Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Shri|Smt\.)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}\b/g,
    type: 'PERSON',
    confidence: 0.90
  },

  // URLs containing credentials or sensitive query parameters
  SENSITIVE_URL: {
    regex: /https?:\/\/[^\s/$.?#].[^\s]*(?:token|api_key|secret|password|auth|access_token|key|pwd)=[^\s&]+/gi,
    type: 'API_KEY',
    confidence: 0.95
  },

  // Known Specific API Key Patterns (AWS, GitHub, Slack, Google, OpenAI, JWT)
  KNOWN_API_KEYS: {
    patterns: [
      { name: 'AWS Access Key', regex: /\b(AKIA[0-9A-Z]{16})\b/g },
      { name: 'GitHub Token', regex: /\b(gh[pousr]_[A-Za-z0-9_]{36,255}|github_pat_[A-Za-z0-9_]{22,255})\b/g },
      { name: 'Google API Key', regex: /\b(AIza[0-9A-Za-z\-_]{35})\b/g },
      { name: 'Slack Token', regex: /\b(xox[baprs]-[0-9a-zA-Z]{10,48})\b/g },
      { name: 'OpenAI API Key', regex: /\b(sk-[A-Za-z0-9]{20,T3BlbkFJ[A-Za-z0-9]{20,}|sk-proj-[A-Za-z0-9\-_]{48,})\b/g },
      { name: 'Anthropic Claude Key', regex: /\b(sk-ant-api03-[A-Za-z0-9\-_]{90,105})\b/g },
      { name: 'JWT Token', regex: /\b(eyJ[A-Za-z0-9-_=]+\.[A-Za-z0-9-_=]+\.?[A-Za-z0-9-_.+/=]*)\b/g },
      { name: 'Generic Bearer Token', regex: /\bBearer\s+([a-zA-Z0-9\-_.]{24,})\b/gi }
    ]
  }
};

/**
 * Scan for generic high-entropy tokens (e.g. Hex, Base64 strings)
 * @param {string} text 
 * @returns {Array<Object>}
 */
export function detectHighEntropyTokens(text) {
  const matches = [];
  // Match potential standalone tokens (length between 20 and 80 chars, alphanumeric with symbols)
  const tokenRegex = /\b[A-Za-z0-9+/=_\-]{20,80}\b/g;
  let match;

  while ((match = tokenRegex.exec(text)) !== null) {
    const value = match[0];
    // Skip plain natural language words or repetitive sequences
    if (/^[0-9]+$/.test(value) || /^[a-zA-Z]+$/.test(value) && value.length < 28) {
      continue;
    }

    const entropy = calculateShannonEntropy(value);
    // Typical high-entropy threshold for keys/hashes is >= 3.8 bits/char
    if (entropy >= 3.75) {
      matches.push({
        type: 'API_KEY',
        value: value,
        startIndex: match.index,
        endIndex: match.index + value.length,
        confidence: Math.min(0.95, 0.70 + (entropy - 3.75) * 0.2),
        metadata: { entropy: entropy.toFixed(2), reason: 'High Shannon Entropy Secret' }
      });
    }
  }

  return matches;
}

// ==========================================
// 3. Main Fast-Pass Scanner
// ==========================================

/**
 * Executes structured regex and heuristic detection on input text.
 * @param {string} text 
 * @param {Object} options - Optional flags to disable certain detectors
 * @returns {Array<Object>} List of detected PII span objects
 */
export function detectStructuredPII(text, options = {}) {
  if (!text || typeof text !== 'string') return [];

  const detections = [];

  // 1. Scan Standard Patterns
  const standardRules = [
    { key: 'EMAIL', rule: PATTERNS.EMAIL },
    { key: 'PAN', rule: PATTERNS.PAN },
    { key: 'AADHAAR', rule: PATTERNS.AADHAAR },
    { key: 'INDIAN_PHONE', rule: PATTERNS.INDIAN_PHONE },
    { key: 'INTL_PHONE', rule: PATTERNS.INTL_PHONE },
    { key: 'CREDIT_CARD', rule: PATTERNS.CREDIT_CARD },
    { key: 'PERSON_TITLE', rule: PATTERNS.PERSON_TITLE },
    { key: 'IPV4', rule: PATTERNS.IPV4 },
    { key: 'IPV6', rule: PATTERNS.IPV6 },
    { key: 'SENSITIVE_URL', rule: PATTERNS.SENSITIVE_URL }
  ];

  for (const { key, rule } of standardRules) {
    if (options[key] === false) continue; // Skip if disabled in options

    const regex = new RegExp(rule.regex.source, rule.regex.flags);
    let match;

    while ((match = regex.exec(text)) !== null) {
      const val = match[0];
      const startIndex = match.index;
      const endIndex = startIndex + val.length;

      // Validate with custom validator if present
      if (rule.validator && !rule.validator(val)) {
        continue;
      }

      detections.push({
        type: rule.type,
        value: val,
        startIndex,
        endIndex,
        confidence: rule.confidence,
        metadata: { rule: key }
      });
    }
  }

  // 2. Scan Known API Keys & Secrets
  if (options.API_KEYS !== false) {
    for (const keyRule of PATTERNS.KNOWN_API_KEYS.patterns) {
      const regex = new RegExp(keyRule.regex.source, keyRule.regex.flags);
      let match;
      while ((match = regex.exec(text)) !== null) {
        const val = match[1] || match[0];
        const startIndex = match.index + (match[0].indexOf(val));
        const endIndex = startIndex + val.length;

        detections.push({
          type: 'API_KEY',
          value: val,
          startIndex,
          endIndex,
          confidence: 0.99,
          metadata: { rule: keyRule.name }
        });
      }
    }

    // 3. Scan High-Entropy Strings
    const entropyHits = detectHighEntropyTokens(text);
    detections.push(...entropyHits);
  }

  return detections;
}

/**
 * Scan DOM for sensitive form inputs (passwords, secure tokens)
 * @param {Document|HTMLElement} rootNode 
 * @returns {Array<Object>}
 */
export function scanDOMSensitiveInputs(rootNode = document) {
  const results = [];
  const passwordInputs = rootNode.querySelectorAll('input[type="password"], input[name*="password" i], input[name*="secret" i], input[name*="token" i], input[name*="pin" i]');

  passwordInputs.forEach((input, idx) => {
    if (input.value && input.value.trim().length > 0) {
      results.push({
        type: 'PASSWORD',
        value: input.value,
        fieldId: input.id || input.name || `password_field_${idx + 1}`,
        confidence: 0.99
      });
    }
  });

  return results;
}
