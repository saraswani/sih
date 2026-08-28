/**
 * PrivacyShield - Redactor & Placeholder Management Module
 * 
 * Merges detections from Regex and NER layers, resolves overlapping boundaries,
 * maintains consistent coreference mappings (e.g. recurring names/emails get the same placeholder),
 * and generates the sanitized text payload.
 */

// Priority weights: Higher weight wins in case of overlapping text spans
const TYPE_PRIORITY = {
  CREDIT_CARD: 100,
  AADHAAR: 95,
  PAN: 90,
  API_KEY: 85,
  PASSWORD: 80,
  EMAIL: 75,
  PHONE: 70,
  IP_ADDRESS: 65,
  PERSON: 50,
  ORGANIZATION: 45,
  LOCATION: 40,
  MISC: 30
};

/**
 * Resolves overlapping entity boundaries by priority and length
 * @param {Array<Object>} allEntities 
 * @returns {Array<Object>} Non-overlapping sorted entity spans
 */
export function resolveOverlaps(allEntities) {
  if (!allEntities || allEntities.length === 0) return [];

  // Sort primarily by start index, secondarily by priority desc, thirdly by span length desc
  const sorted = [...allEntities].sort((a, b) => {
    if (a.startIndex !== b.startIndex) {
      return a.startIndex - b.startIndex;
    }
    const prioA = TYPE_PRIORITY[a.type] || 0;
    const prioB = TYPE_PRIORITY[b.type] || 0;
    if (prioA !== prioB) {
      return prioB - prioA;
    }
    return (b.endIndex - b.startIndex) - (a.endIndex - a.startIndex);
  });

  const nonOverlapping = [];

  for (const entity of sorted) {
    if (entity.startIndex >= entity.endIndex) continue;

    // Check conflict with already accepted entities
    const conflictIndex = nonOverlapping.findIndex(existing => {
      return !(entity.endIndex <= existing.startIndex || entity.startIndex >= existing.endIndex);
    });

    if (conflictIndex === -1) {
      nonOverlapping.push(entity);
    } else {
      const existing = nonOverlapping[conflictIndex];
      const prioEntity = TYPE_PRIORITY[entity.type] || 0;
      const prioExisting = TYPE_PRIORITY[existing.type] || 0;

      // Replace existing if current has strictly higher priority
      if (prioEntity > prioExisting) {
        nonOverlapping[conflictIndex] = entity;
      } else if (prioEntity === prioExisting) {
        const lenEntity = entity.endIndex - entity.startIndex;
        const lenExisting = existing.endIndex - existing.startIndex;
        if (lenEntity > lenExisting) {
          nonOverlapping[conflictIndex] = entity;
        }
      }
      // Otherwise ignore current entity as existing has precedence
    }
  }

  // Final sort by start index
  return nonOverlapping.sort((a, b) => a.startIndex - b.startIndex);
}

/**
 * Redacts PII in text and creates a secure in-memory placeholder mapping
 * 
 * @param {string} text - Raw input text
 * @param {Array<Object>} rawEntities - Combined entities from Regex and NER
 * @returns {Object} { redactedText, mapping, reverseMapping, detectedEntities, stats }
 */
export function redactText(text, rawEntities = []) {
  if (!text) {
    return {
      redactedText: '',
      mapping: {},
      reverseMapping: {},
      detectedEntities: [],
      stats: { totalRedacted: 0, byType: {} }
    };
  }

  const entities = resolveOverlaps(rawEntities);

  // In-memory mapping stores
  const mapping = {};        // { "[PERSON_1]": "Rahul Sharma" }
  const reverseMapping = {}; // { "Rahul Sharma": "[PERSON_1]" }
  const typeCounters = {};   // { PERSON: 1, EMAIL: 2 }
  const statsByType = {};    // { PERSON: 1, EMAIL: 2 }

  let redactedText = '';
  let lastIndex = 0;

  for (const entity of entities) {
    // Append unmodified preceding text
    if (entity.startIndex > lastIndex) {
      redactedText += text.substring(lastIndex, entity.startIndex);
    }

    const originalValue = text.substring(entity.startIndex, entity.endIndex);
    const normalizedKey = originalValue.trim();

    // Check if this exact entity was already assigned a placeholder (Coreference Resolution)
    let placeholder = reverseMapping[normalizedKey];

    if (!placeholder) {
      const typeKey = entity.type.toUpperCase();
      typeCounters[typeKey] = (typeCounters[typeKey] || 0) + 1;
      placeholder = `[${typeKey}_${typeCounters[typeKey]}]`;

      mapping[placeholder] = originalValue;
      reverseMapping[normalizedKey] = placeholder;
    }

    statsByType[entity.type] = (statsByType[entity.type] || 0) + 1;
    redactedText += placeholder;
    lastIndex = entity.endIndex;

    // Attach assigned placeholder to entity object for UI debugging/highlighting
    entity.placeholder = placeholder;
  }

  // Append remaining text
  if (lastIndex < text.length) {
    redactedText += text.substring(lastIndex);
  }

  return {
    redactedText,
    mapping,
    reverseMapping,
    detectedEntities: entities,
    stats: {
      totalRedacted: entities.length,
      byType: statsByType
    }
  };
}

/**
 * Ephemeral Session Storage Helper (NEVER saves to local/sync storage)
 */
export class SessionMappingStore {
  constructor() {
    this._store = new Map();
  }

  saveSession(sessionId, mappingData) {
    this._store.set(sessionId, {
      mapping: mappingData.mapping,
      createdAt: Date.now()
    });
  }

  getSession(sessionId) {
    return this._store.get(sessionId) || null;
  }

  clearSession(sessionId) {
    this._store.delete(sessionId);
  }

  clearAll() {
    this._store.clear();
  }
}

export const sessionStore = new SessionMappingStore();
