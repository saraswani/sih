/**
 * PrivacyShield - De-redactor Module
 * 
 * Replaces placeholder tokens (e.g. [PERSON_1], [AADHAAR_1], [API_KEY_1]) in the Cloud AI's
 * response back with the original sensitive values stored exclusively in client memory.
 * Handles exact matches, markdown formatting, casing variations, and bare token references.
 */

/**
 * Replaces placeholder tokens in text with their mapped original values.
 * 
 * @param {string} aiResponseText - The raw response from Cloud LLM
 * @param {Object} mapping - Object mapping placeholder tokens to original values e.g. { "[PERSON_1]": "Rahul Sharma" }
 * @param {Object} options - { highlightHtml: boolean, customClass: string }
 * @returns {Object} { deRedactedText, deRedactedHtml, restoredCount, restoredTokens }
 */
export function deRedactText(aiResponseText, mapping = {}, options = {}) {
  if (!aiResponseText || typeof aiResponseText !== 'string') {
    return {
      deRedactedText: '',
      deRedactedHtml: '',
      restoredCount: 0,
      restoredTokens: []
    };
  }

  let textResult = aiResponseText;
  let htmlResult = escapeHtml(aiResponseText);
  let restoredCount = 0;
  const restoredTokens = [];

  // Sort placeholders by length descending to prevent partial token replacement
  const tokens = Object.keys(mapping).sort((a, b) => b.length - a.length);

  for (const token of tokens) {
    const originalValue = mapping[token];
    if (originalValue === undefined || originalValue === null) continue;

    // Clean core token name e.g. "API_KEY_1" from "[API_KEY_1]"
    const coreName = token.replace(/^\[|\]$/g, '');
    const coreEscaped = escapeRegex(coreName);

    // Flexible patterns for the token in the AI response:
    // 1. Bracketed (case-insensitive, optional internal whitespace): \[\s*API_KEY_1\s*\] or \[\s*API_KEY[\s_]*1\s*\]
    const bracketPattern = new RegExp(`\\[\\s*${coreEscaped.replace(/_/g, '[\\s_]*')}\\s*\\]`, 'gi');

    // 2. Bare token: \bAPI_KEY_1\b
    const barePattern = new RegExp(`\\b${coreEscaped}\\b`, 'g');

    let tokenMatches = 0;

    // A. Replace bracketed variants in plain text
    textResult = textResult.replace(bracketPattern, () => {
      tokenMatches++;
      return originalValue;
    });

    // B. Replace bare tokens in plain text if any remain
    textResult = textResult.replace(barePattern, () => {
      tokenMatches++;
      return originalValue;
    });

    // C. Replace in HTML result for visual diff highlighting
    if (options.highlightHtml) {
      const escapedValue = escapeHtml(originalValue);
      const spanClass = options.customClass || 'restored-pii';
      const highlightedSpan = `<span class="${spanClass}" data-token="${escapeHtml(token)}" title="🛡️ Locally Replaced from ${escapeHtml(token)}">${escapedValue}</span>`;

      htmlResult = htmlResult.replace(bracketPattern, highlightedSpan);
      htmlResult = htmlResult.replace(barePattern, highlightedSpan);
    }

    if (tokenMatches > 0) {
      restoredCount += tokenMatches;
      restoredTokens.push({
        token,
        originalValue,
        count: tokenMatches
      });
    }
  }

  return {
    deRedactedText: textResult,
    deRedactedHtml: htmlResult,
    restoredCount,
    restoredTokens
  };
}

/**
 * Helper to escape HTML characters
 */
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Helper to escape regex special characters
 */
function escapeRegex(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
