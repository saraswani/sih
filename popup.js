/**
 * PrivacyShield - Popup Control Center
 */

document.addEventListener('DOMContentLoaded', async () => {
  const extApi = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;

  const apiStatusDot = document.getElementById('apiStatusDot');
  const apiStatusText = document.getElementById('apiStatusText');
  const modelPill = document.getElementById('modelPill');
  const btnTriggerPageScan = document.getElementById('btnTriggerPageScan');
  const toggleFab = document.getElementById('toggleFab');
  const btnOptions = document.getElementById('btnOptions');
  const btnOpenOptions = document.getElementById('btnOpenOptions');
  const popupApiKeyInput = document.getElementById('popupApiKeyInput');
  const btnSavePopupKey = document.getElementById('btnSavePopupKey');
  const popupKeyFeedback = document.getElementById('popupKeyFeedback');

  // Load Status & Configuration
  try {
    const data = await extApi.storage.local.get(['geminiApiKey', 'config']);
    const config = data.config || {};
    modelPill.textContent = config.model || 'gemini-3.6-flash';

    if (data.geminiApiKey) {
      popupApiKeyInput.value = data.geminiApiKey;
    }

    if (config.demoMode) {
      apiStatusDot.className = 'status-dot amber';
      apiStatusText.textContent = 'Demo Simulator Active';
    } else if (data.geminiApiKey && data.geminiApiKey.trim().length > 0) {
      apiStatusDot.className = 'status-dot green';
      apiStatusText.textContent = 'Gemini Key Connected';
    } else {
      apiStatusDot.className = 'status-dot amber';
      apiStatusText.textContent = 'Gemini Key Required';
    }

    if (config.floatingButtonEnabled !== undefined) {
      toggleFab.checked = config.floatingButtonEnabled;
    }
  } catch (err) {
    apiStatusDot.className = 'status-dot amber';
    apiStatusText.textContent = 'PrivacyShield Active';
  }

  // Quick API Key Save
  btnSavePopupKey.addEventListener('click', async () => {
    const key = popupApiKeyInput.value.trim();
    if (!key) {
      popupKeyFeedback.textContent = 'Please paste a valid key';
      popupKeyFeedback.className = 'api-key-feedback error';
      return;
    }
    await extApi.storage.local.set({ geminiApiKey: key });
    popupKeyFeedback.textContent = '✓ Saved securely!';
    popupKeyFeedback.className = 'api-key-feedback success';
    apiStatusDot.className = 'status-dot green';
    apiStatusText.textContent = 'Gemini Key Connected';
    setTimeout(() => { popupKeyFeedback.textContent = ''; }, 2500);
  });

  // Trigger Live Page Scan
  btnTriggerPageScan.addEventListener('click', () => {
    extApi.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs && tabs[0] && tabs[0].id) {
        extApi.tabs.sendMessage(tabs[0].id, { action: 'TRIGGER_PAGE_SCAN' }, () => {
          // Close popup so user sees page redactions immediately
          window.close();
        });
      }
    });
  });

  // Toggle Floating Action Button
  toggleFab.addEventListener('change', async () => {
    const isEnabled = toggleFab.checked;
    const current = await extApi.storage.local.get(['config']);
    const config = current.config || {};
    config.floatingButtonEnabled = isEnabled;
    await extApi.storage.local.set({ config: config });

    extApi.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs && tabs[0] && tabs[0].id) {
        extApi.tabs.sendMessage(tabs[0].id, { action: 'TOGGLE_FAB', enabled: isEnabled });
      }
    });
  });

  // Options Page Navigation
  const openOptions = () => extApi.runtime.openOptionsPage();
  if (btnOptions) btnOptions.addEventListener('click', openOptions);
  if (btnOpenOptions) btnOpenOptions.addEventListener('click', openOptions);
});
