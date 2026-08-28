/**
 * PrivacyShield - Cross-Browser WebExtension Polyfill
 * 
 * Provides unified promise-based and callback-compatible access to extension APIs
 * across Chromium (Chrome, Edge, Brave) and Gecko (Firefox) environments.
 */

(function (global) {
  // If native browser global is already present (e.g. Firefox), use it
  if (typeof global.browser !== 'undefined' && global.browser.runtime) {
    global.psBrowser = global.browser;
    return;
  }

  // Fallback to chrome global in Chromium
  if (typeof global.chrome !== 'undefined' && global.chrome.runtime) {
    const chromeApi = global.chrome;

    // Helper to wrap callback-based chrome APIs into Promises if not already promise-returning
    const promisify = (fn, context) => {
      return (...args) => {
        return new Promise((resolve, reject) => {
          try {
            fn.call(context, ...args, (result) => {
              const err = chromeApi.runtime.lastError;
              if (err) {
                reject(new Error(err.message || String(err)));
              } else {
                resolve(result);
              }
            });
          } catch (e) {
            reject(e);
          }
        });
      };
    };

    const polyfill = {
      runtime: {
        id: chromeApi.runtime.id,
        getURL: (path) => chromeApi.runtime.getURL(path),
        sendMessage: (msg, options) => {
          return new Promise((resolve, reject) => {
            chromeApi.runtime.sendMessage(msg, options, (response) => {
              const err = chromeApi.runtime.lastError;
              if (err) {
                // Return gracefully on port close
                resolve(response);
              } else {
                resolve(response);
              }
            });
          });
        },
        onMessage: chromeApi.runtime.onMessage,
        onInstalled: chromeApi.runtime.onInstalled,
        openOptionsPage: promisify(chromeApi.runtime.openOptionsPage, chromeApi.runtime),
        lastError: chromeApi.runtime.lastError
      },
      storage: {
        local: {
          get: (keys) => {
            return new Promise((resolve, reject) => {
              chromeApi.storage.local.get(keys, (items) => {
                const err = chromeApi.runtime.lastError;
                if (err) reject(new Error(err.message));
                else resolve(items);
              });
            });
          },
          set: (items) => {
            return new Promise((resolve, reject) => {
              chromeApi.storage.local.set(items, () => {
                const err = chromeApi.runtime.lastError;
                if (err) reject(new Error(err.message));
                else resolve();
              });
            });
          },
          remove: (keys) => {
            return new Promise((resolve, reject) => {
              chromeApi.storage.local.remove(keys, () => {
                const err = chromeApi.runtime.lastError;
                if (err) reject(new Error(err.message));
                else resolve();
              });
            });
          },
          clear: () => {
            return new Promise((resolve, reject) => {
              chromeApi.storage.local.clear(() => {
                const err = chromeApi.runtime.lastError;
                if (err) reject(new Error(err.message));
                else resolve();
              });
            });
          }
        }
      },
      tabs: {
        query: (queryInfo) => {
          return new Promise((resolve, reject) => {
            chromeApi.tabs.query(queryInfo, (tabs) => {
              const err = chromeApi.runtime.lastError;
              if (err) reject(new Error(err.message));
              else resolve(tabs);
            });
          });
        },
        sendMessage: (tabId, message, options) => {
          return new Promise((resolve, reject) => {
            chromeApi.tabs.sendMessage(tabId, message, options, (response) => {
              const err = chromeApi.runtime.lastError;
              if (err) resolve(null);
              else resolve(response);
            });
          });
        },
        captureVisibleTab: (windowId, options) => {
          return new Promise((resolve, reject) => {
            const cb = (dataUrl) => {
              const err = chromeApi.runtime.lastError;
              if (err) {
                // Fallback attempt without windowId
                chromeApi.tabs.captureVisibleTab(null, options || { format: 'png' }, (fallbackUrl) => {
                  if (chromeApi.runtime.lastError) resolve(null);
                  else resolve(fallbackUrl);
                });
              } else {
                resolve(dataUrl);
              }
            };
            if (typeof windowId === 'number') {
              chromeApi.tabs.captureVisibleTab(windowId, options || { format: 'png' }, cb);
            } else {
              chromeApi.tabs.captureVisibleTab(null, options || { format: 'png' }, cb);
            }
          });
        }
      }
    };

    global.browser = global.browser || polyfill;
    global.psBrowser = polyfill;
  } else {
    // Dummy shim if neither is present (e.g. node.js unit test context)
    global.psBrowser = {
      runtime: { getURL: (p) => p },
      storage: { local: { get: async () => ({}), set: async () => {} } }
    };
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));

export const psBrowser = typeof globalThis !== 'undefined' && globalThis.psBrowser ? globalThis.psBrowser : null;
export default psBrowser;
