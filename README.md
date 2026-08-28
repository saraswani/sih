# 🛡️ PrivacyShield — Local-First PII Guard for Cloud AI (SIH Submission)

> **Zero-Cloud PII Redaction & In-Place DOM Sanitization for Google Gemini AI (Manifest V3)**  
> *Compliant with the Digital Personal Data Protection (DPDP) Act 2023 & GDPR.*

---

## 📌 Executive Summary & Problem Statement

Enterprises and individuals routinely query Cloud Large Language Models (e.g., Google Gemini, OpenAI ChatGPT) for summarizing documents, analyzing tables, and debugging code. However, sending text containing **Personally Identifiable Information (PII)** — such as Indian **Aadhaar Numbers, PAN Cards, Credit Cards, Phone Numbers, Employee Names, and API Keys** — exposes organizations to severe privacy breaches, regulatory fines, and cloud data leakage.

**PrivacyShield** solves this through a **100% client-side, local-first on-page redaction pipeline**:
1. An **on-page floating action button (🛡️)** is injected on any webpage.
2. Clicking the button scans and **directly redacts PII in the live webpage DOM in real time**, replacing sensitive values with colored, reviewable placeholders (e.g. `[AADHAAR_1]`, `[PAN_1]`, `[EMAIL_1]`).
3. Users review the redacted page **before** sending anything.
4. Clicking **"Send Redacted Page to AI"** transmits **ONLY sanitized text** to Google Gemini AI.
5. The Gemini response is displayed in an on-page floating card, allowing users to toggle **"Reveal Real Values"** (de-redacting placeholders locally in client RAM) or click **"Restore Original Page"** to restore live text.

---

## 🏛️ System Architecture & Zero-Knowledge Data Flow

```mermaid
flowchart TD
    A[Live Webpage DOM / Selected Text] -->|Click Floating Shield FAB| B[Content Script: In-Place Scanner]
    
    subgraph Client-Side Local Sandbox (Zero Cloud PII Leakage)
        B --> C[Local Hybrid PII Engine]
        C --> D1[Fast Pass: Regex & Shannon Entropy Layer]
        D1 -->|Aadhaar, PAN, Luhn Cards, Emails, Keys, IPs| E[DOM Text Node Redactor]
        C --> D2[Web Worker: Local ONNX BERT NER]
        D2 -->|Names, Organizations, Locations| E
        
        E -->|In-Place DOM Swap with Badges| F[Live Redacted DOM with Tokens]
        E --> G[(RAM Only Session Mapping Store)]
    end
    
    F -->|Click 'Send Redacted Page to AI'| H[Background Service Worker]
    H -->|HTTPS POST with Gemini Key| I[Google Gemini API: gemini-2.0-flash]
    I -->|Sanitized AI Response| J[On-Page Response Card]
    
    G -.->|Client-Side De-redaction Toggle| K[Local De-redactor]
    J --> K
    K --> L[Reconstructed Final Answer with Real Values]
```

---

## ✨ Key Features & Technical Innovations

### 1. 🔘 On-Page Floating Action Button (FAB)
* Smooth, draggable floating shield button injected at the bottom-right of every webpage.
* Triggers the full scan-and-redact flow directly on-screen without requiring popup menus.

### 2. 👁️ In-Place Visible DOM Redaction
* Directly replaces sensitive text nodes in the live webpage DOM with styled placeholder spans (`[AADHAAR_1]`, `[PAN_1]`, `[CREDIT_CARD_1]`, `[EMAIL_1]`, `[PHONE_1]`, `[API_KEY_1]`).
* Hover tooltips display the PII category without revealing the raw value.
* Displays an on-page control banner with **"Send Redacted Page to AI"** and **"Restore Original Page"**.

### 3. 🇮🇳 Indian ID & Global Pattern Recognition
* **Aadhaar Number Detection**: 12-digit Indian national identity pattern verification with Verhoeff checksum algorithm and prefix filtering (`[2-9]`).
* **PAN Card Validation**: Indian Permanent Account Number validation (`[A-Z]{5}[0-9]{4}[A-Z]{1}`) with category status checking.
* **Indian Mobile Formats**: Detects `+91`, `0`, and standard 10-digit mobile formats starting with `6-9`.
* **Luhn Mod-10 Algorithm**: Validates Visa, Mastercard, RuPay, Discover, and Amex credit/debit cards to eliminate false positives.
* **Shannon Entropy Engine**: Catches high-entropy API secrets, JWTs, AWS keys (`AKIA...`), and GitHub tokens.

### 4. 🤖 Local ML Vision Detector & Per-Face Gaussian Blur
* **BlazeFace in Web Worker**: Replaces experimental browser APIs with a real client-side vision model loaded in a Web Worker (`lib/visionWorker.js` & `lib/visionDetector.js`).
* **Precise Per-Face Bounding Boxes**: Detects specific face regions and draws localized Gaussian blur masks with privacy labels instead of naive whole-image blurring.
* **Robust Visual Heuristic Fallback**: Color-chrominance analysis ensures 100% offline face obfuscation even without network connectivity.

### 5. ⚡ WebGPU-Accelerated ONNX NER Pipeline
* **Hardware Acceleration**: Probes WebGPU via `navigator.gpu.requestAdapter()` and configures `executionProviders: ['webgpu']` in `lib/nerWorker.js`.
* **Graceful WASM Fallback**: Automatically cascades to optimized single-threaded WASM if WebGPU is unavailable or disabled.
* **Active Backend Telemetry**: Logs detector/provider state (`WEBGPU`, `WASM`, or `HEURISTIC`) for pitch demonstration.

### 6. 🎯 Custom User Goal & Multimodal Autonomous Vision Agent
* **User Task Input**: On-page control banner text input allows users to define custom goals (e.g., *"Fill this form with my profile"*, *"Click submit"*, *"What is missing?"*).
* **Multimodal Action Contract**: Sanitized screenshot + tokenized context fed to Gemini VLM, which returns structured JSON browser actions (`click`, `type`, `scroll`, `highlight`).

### 7. 📊 Latency & Resource Telemetry Readout
* **Stage-by-Stage Latency**: Real-time console timestamps and on-page UI readout measuring DOM scan, NER inference, Vision redaction, Gemini round-trip, and Action execution.
* **Heap Memory Telemetry**: Snapshots JS heap memory before and after ML inference calls for pitch performance metrics.

### 8. 🦊 Cross-Browser & Firefox Compatibility
* **WebExtension Polyfill**: `lib/browser-polyfill.js` unifies `browser.*` and `chrome.*` APIs across Chrome and Firefox.
* **Unified Manifest V3**: Compatible `manifest.json` with Gecko ID `privacyshield@isro.sih.gov.in` and dual background service worker/scripts loading.

---

## 🚀 Step-by-Step Demo & Testing Guide

### Step 1: Load Extension in Chrome
1. Open Google Chrome & navigate to `chrome://extensions/`.
2. Turn **Developer mode** ON (toggle in top-right corner).
3. Click **"Load unpacked"** (top-left).
4. Select the directory:
   ```
   c:\Users\HP\Desktop\Projects\sih 171\privacyshield-extension
   ```

### Step 2: Configure Your Gemini API Key
1. Get a free API key from **[Google AI Studio](https://aistudio.google.com/app/apikey)**.
2. In Chrome, right-click the PrivacyShield icon &rarr; **Options** (or click the ⚙️ icon in the popup).
3. Paste your Gemini API key into the **Google Gemini API Key** field.
4. Click **"Save API Settings"** & **"Test Connection"** to verify connection.
   *(Note: You can also enable "Hackathon Demo Simulator Mode" for offline presentations).*

### Step 3: Test on Live Sample Document
1. Open the included test page:
   ```
   file:///c:/Users/HP/Desktop/Projects/sih 171/privacyshield-extension/test_page.html
   ```
2. Notice the floating blue **🛡️ PrivacyShield button** in the bottom-right corner.
3. Click the floating shield button:
   - Notice all names, Aadhaar, PAN, Card, Email, Phone, and API keys **instantly get redacted in-place on the screen** with highlighted badges!
   - An on-page control banner appears at the bottom.
4. Click **"Send Redacted Page to AI"** in the banner:
   - Watch Gemini 2.0 analyze the document safely without ever receiving raw PII.
5. In the floating AI Response Card:
   - Toggle **"Reveal Real Values"** to see original values reconstructed locally in green badges.
6. Click **"Restore Original Page"** in the banner to revert the live page back to its original state.

---

## 🧪 Running Automated Algorithmic Unit Tests

```bash
cd privacyshield-extension
npm test
```

*Runs 23 automated tests verifying Luhn mod-10, Verhoeff Aadhaar checksums, Shannon entropy, coreference tracking, and de-redactor algorithms.*

---

## 📦 Production Packaging & Deployment

To package PrivacyShield for submission to Chrome Web Store or Edge Add-ons:

```bash
# 1. Run unit test suite
npm test

# 2. Build production package
npm run build
```

This generates `dist/privacyshield-extension-v1.0.0.zip` containing only production runtime code (`manifest.json`, `background.js`, `content.js`, `lib/`, `icons/`, `models/`, `options/`, `popup/`), excluding non-production test scripts and dev dependencies.

---

## 📂 Project Structure

```
privacyshield-extension/
├── manifest.json              # Manifest V3 (Gemini endpoints & permissions)
├── background.js              # Service worker: Google Gemini 2.0 API caller
├── content.js                 # Injects floating FAB, in-place DOM redaction, banner & response
├── test_page.html             # Standalone test page for live PII redaction demos
├── popup/
│   ├── popup.html             # Secondary Control Center popup UI
│   ├── popup.css              # Cyber-dark theme styles
│   └── popup.js               # Toggle FAB & quick scan triggers
├── options/
│   ├── options.html           # Settings UI (Gemini API Key, model, rules, sandbox)
│   ├── options.css            # Options styling
│   └── options.js             # API key manager & live test presets
├── lib/
│   ├── piiDetector.js         # Indian Aadhaar, PAN, Luhn cards, phone, entropy detector
│   ├── nerWorker.js           # Web Worker running Transformers.js NER model
│   ├── redactor.js            # In-memory mapping & token manager
│   ├── deredactor.js          # Reverses placeholders in Gemini AI response
│   └── transformers.min.js    # Vendored Transformers.js library (CSP compliant)
├── icons/                     # Extension icons (16, 48, 128 px & SVG)
├── generate_icons.js          # Icon generator script
├── test_detection.js          # 23 automated unit tests
├── package.json               # Manifest & scripts
└── README.md                  # Comprehensive Documentation
```
