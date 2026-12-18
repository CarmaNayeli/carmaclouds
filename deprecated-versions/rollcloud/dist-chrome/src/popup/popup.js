(() => {
  // ../core/src/common/browser-polyfill.js
  console.log("Loading browser polyfill...");
  var globalScope = typeof window !== "undefined" ? window : self;
  var browserAPI2;
  if (typeof browser !== "undefined" && browser.runtime) {
    console.log("Detected Firefox");
    browserAPI2 = browser;
  } else if (typeof chrome !== "undefined" && chrome.runtime) {
    console.log("Detected Chrome");
    const isChromeContextValid = () => {
      try {
        return chrome && chrome.runtime && chrome.runtime.id;
      } catch (error) {
        return false;
      }
    };
    browserAPI2 = {
      runtime: {
        sendMessage: (message, callback) => {
          if (typeof callback === "function") {
            try {
              if (!isChromeContextValid()) {
                console.error("Extension context invalidated");
                callback(null);
                return;
              }
              chrome.runtime.sendMessage(message, callback);
            } catch (error) {
              console.error("Extension context error:", error.message);
              callback(null);
            }
            return;
          }
          return new Promise((resolve, reject) => {
            try {
              if (!isChromeContextValid()) {
                reject(new Error("Extension context invalidated"));
                return;
              }
              chrome.runtime.sendMessage(message, (response) => {
                if (chrome.runtime.lastError) {
                  reject(new Error(chrome.runtime.lastError.message));
                } else {
                  resolve(response);
                }
              });
            } catch (error) {
              console.error("Extension context error:", error.message);
              reject(error);
            }
          });
        },
        onMessage: chrome.runtime.onMessage,
        getURL: (path) => {
          try {
            if (!isChromeContextValid())
              return null;
            return chrome.runtime.getURL(path);
          } catch (error) {
            console.error("Extension context error:", error.message);
            return null;
          }
        },
        getManifest: () => {
          try {
            if (!isChromeContextValid())
              return null;
            return chrome.runtime.getManifest();
          } catch (error) {
            console.error("Extension context error:", error.message);
            return null;
          }
        },
        get id() {
          try {
            if (!isChromeContextValid())
              return null;
            return chrome.runtime.id;
          } catch (error) {
            console.error("Extension context error:", error.message);
            return null;
          }
        },
        get lastError() {
          try {
            if (!isChromeContextValid())
              return null;
            return chrome.runtime.lastError;
          } catch (error) {
            return null;
          }
        },
        connectNative: (application) => {
          try {
            if (!isChromeContextValid()) {
              console.error("Extension context invalidated");
              return null;
            }
            const port = chrome.runtime.connectNative(application);
            if (chrome.runtime.lastError) {
              console.warn("Native messaging error:", chrome.runtime.lastError.message);
              return null;
            }
            return port;
          } catch (error) {
            console.error("Native messaging error:", error.message);
            return null;
          }
        }
      },
      storage: {
        local: {
          get: (keys) => {
            return new Promise((resolve, reject) => {
              try {
                if (!isChromeContextValid()) {
                  reject(new Error("Extension context invalidated"));
                  return;
                }
                chrome.storage.local.get(keys, (result) => {
                  if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                  } else {
                    resolve(result);
                  }
                });
              } catch (error) {
                reject(new Error("Extension context invalidated"));
              }
            });
          },
          set: (items) => {
            return new Promise((resolve, reject) => {
              try {
                if (!isChromeContextValid()) {
                  reject(new Error("Extension context invalidated"));
                  return;
                }
                chrome.storage.local.set(items, () => {
                  if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                  } else {
                    resolve();
                  }
                });
              } catch (error) {
                reject(new Error("Extension context invalidated"));
              }
            });
          },
          remove: (keys) => {
            return new Promise((resolve, reject) => {
              try {
                if (!isChromeContextValid()) {
                  reject(new Error("Extension context invalidated"));
                  return;
                }
                chrome.storage.local.remove(keys, () => {
                  if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                  } else {
                    resolve();
                  }
                });
              } catch (error) {
                reject(new Error("Extension context invalidated"));
              }
            });
          },
          clear: () => {
            return new Promise((resolve, reject) => {
              try {
                if (!isChromeContextValid()) {
                  reject(new Error("Extension context invalidated"));
                  return;
                }
                chrome.storage.local.clear(() => {
                  if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                  } else {
                    resolve();
                  }
                });
              } catch (error) {
                reject(new Error("Extension context invalidated"));
              }
            });
          }
        }
      },
      tabs: {
        query: (queryInfo) => {
          return new Promise((resolve, reject) => {
            try {
              if (!isChromeContextValid()) {
                reject(new Error("Extension context invalidated"));
                return;
              }
              chrome.tabs.query(queryInfo, (tabs) => {
                if (chrome.runtime.lastError) {
                  reject(new Error(chrome.runtime.lastError.message));
                } else {
                  resolve(tabs);
                }
              });
            } catch (error) {
              reject(new Error("Extension context invalidated"));
            }
          });
        },
        sendMessage: (tabId, message, callback) => {
          if (typeof callback === "function") {
            try {
              if (!isChromeContextValid()) {
                console.error("Extension context invalidated");
                callback(null);
                return;
              }
              chrome.tabs.sendMessage(tabId, message, callback);
            } catch (error) {
              console.error("Extension context error:", error.message);
              callback(null);
            }
            return;
          }
          return new Promise((resolve, reject) => {
            try {
              if (!isChromeContextValid()) {
                reject(new Error("Extension context invalidated"));
                return;
              }
              chrome.tabs.sendMessage(tabId, message, (response) => {
                if (chrome.runtime.lastError) {
                  reject(new Error(chrome.runtime.lastError.message));
                } else {
                  resolve(response);
                }
              });
            } catch (error) {
              console.error("Extension context error:", error.message);
              reject(error);
            }
          });
        },
        create: (createProperties) => {
          return new Promise((resolve, reject) => {
            try {
              if (!isChromeContextValid()) {
                reject(new Error("Extension context invalidated"));
                return;
              }
              chrome.tabs.create(createProperties, (tab) => {
                if (chrome.runtime.lastError) {
                  reject(new Error(chrome.runtime.lastError.message));
                } else {
                  resolve(tab);
                }
              });
            } catch (error) {
              reject(new Error("Extension context invalidated"));
            }
          });
        },
        update: (tabId, updateProperties) => {
          return new Promise((resolve, reject) => {
            try {
              if (!isChromeContextValid()) {
                reject(new Error("Extension context invalidated"));
                return;
              }
              chrome.tabs.update(tabId, updateProperties, (tab) => {
                if (chrome.runtime.lastError) {
                  reject(new Error(chrome.runtime.lastError.message));
                } else {
                  resolve(tab);
                }
              });
            } catch (error) {
              reject(new Error("Extension context invalidated"));
            }
          });
        }
      }
    };
  } else {
    console.error("FATAL: No browser API available!");
    throw new Error("No browser API available");
  }
  globalScope.browserAPI = browserAPI2;
  if (!globalScope.browserAPI || !globalScope.browserAPI.runtime) {
    console.error("FATAL: Browser API not available!");
    throw new Error("Browser API not available");
  }
  console.log("Browser API ready:", typeof browser !== "undefined" && browserAPI2 === browser ? "Firefox" : "Chrome");

  // src/popup/popup.js
  document.addEventListener("DOMContentLoaded", () => {
    console.log("Popup DOMContentLoaded fired");
    if (typeof browserAPI === "undefined" && typeof window.browserAPI === "undefined") {
      console.error("FATAL: browserAPI is not defined!");
      debug.error("FATAL: browserAPI is not defined!");
      document.body.innerHTML = `
      <div style="padding: 20px; color: red; font-family: Arial;">
        <h2>Error: Browser API Not Loaded</h2>
        <p>The browser polyfill failed to load.</p>
        <p><strong>Steps to fix:</strong></p>
        <ol>
          <li>Go to chrome://extensions/</li>
          <li>Click "Remove" on RollCloud</li>
          <li>Reload the extension fresh</li>
        </ol>
        <p style="font-size: 12px; color: #666;">
          Check the console (F12) for more details.
        </p>
      </div>
    `;
      return;
    }
    console.log("browserAPI is available");
    debug.log("browserAPI is available");
    const storage = {
      async get(keys) {
        return new Promise((resolve, reject) => {
          try {
            const result = browserAPI.storage.local.get(keys);
            if (result && typeof result.then === "function") {
              result.then(resolve).catch(reject);
            } else {
              browserAPI.runtime.lastError ? reject(new Error(browserAPI.runtime.lastError.message)) : resolve(result);
            }
          } catch (error) {
            reject(error);
          }
        });
      },
      async set(items) {
        return new Promise((resolve, reject) => {
          try {
            const result = browserAPI.storage.local.set(items);
            if (result && typeof result.then === "function") {
              result.then(resolve).catch(reject);
            } else {
              browserAPI.runtime.lastError ? reject(new Error(browserAPI.runtime.lastError.message)) : resolve();
            }
          } catch (error) {
            reject(error);
          }
        });
      },
      async remove(keys) {
        return new Promise((resolve, reject) => {
          try {
            const result = browserAPI.storage.local.remove(keys);
            if (result && typeof result.then === "function") {
              result.then(resolve).catch(reject);
            } else {
              browserAPI.runtime.lastError ? reject(new Error(browserAPI.runtime.lastError.message)) : resolve();
            }
          } catch (error) {
            reject(error);
          }
        });
      }
    };
    try {
      console.log("About to call initializePopup()");
      initializePopup();
      console.log("initializePopup() completed");
    } catch (error) {
      const logger = typeof debug !== "undefined" ? debug : console;
      console.error("Popup initialization error:", error);
      logger.error("Popup initialization error:", error);
      document.body.innerHTML = `
      <div style="padding: 20px; color: red; font-family: Arial;">
        <h2>Initialization Error</h2>
        <p>${error.message}</p>
        <pre style="background: #f0f0f0; padding: 10px; overflow: auto;">${error.stack}</pre>
      </div>
    `;
    }
    function initializePopup() {
      try {
        const manifest = browserAPI.runtime.getManifest();
        const versionDisplay = document.getElementById("versionDisplay");
        if (versionDisplay && manifest.version) {
          versionDisplay.textContent = `v${manifest.version}`;
        }
      } catch (e) {
        console.log("Could not read manifest version:", e);
      }
      checkExperimentalBuild();
      const loginSection = document.getElementById("loginSection");
      const mainSection = document.getElementById("mainSection");
      const autoConnectBtn = document.getElementById("autoConnectBtn");
      const usernameLoginForm = document.getElementById("usernameLoginForm");
      const usernameInput = document.getElementById("username");
      const passwordInput = document.getElementById("password");
      const usernameLoginBtn = document.getElementById("usernameLoginBtn");
      const loginError = document.getElementById("loginError");
      const logoutBtn = document.getElementById("logoutBtn");
      const exportBtn = document.getElementById("exportBtn");
      const importBtn = document.getElementById("importBtn");
      const importFile = document.getElementById("importFile");
      const cloudSyncBtn = document.getElementById("cloudSyncBtn");
      const characterSelector = document.getElementById("characterSelector");
      const characterSelect = document.getElementById("characterSelect");
      const statusIcon = document.getElementById("statusIcon");
      const statusText = document.getElementById("statusText");
      const characterInfo = document.getElementById("characterInfo");
      const charName = document.getElementById("charName");
      const charLevel = document.getElementById("charLevel");
      const charClass = document.getElementById("charClass");
      const charRace = document.getElementById("charRace");
      const syncBtn = document.getElementById("syncBtn");
      const showSheetBtn = document.getElementById("showSheetBtn");
      const clearLocalBtn = document.getElementById("clearLocalBtn");
      const clearCloudBtn = document.getElementById("clearCloudBtn");
      const syncCharacterToCloudBtn = document.getElementById("syncCharacterToCloudBtn");
      const howToBtn = document.getElementById("howToBtn");
      const settingsBtn = document.getElementById("settingsBtn");
      const settingsMenu = document.getElementById("settingsMenu");
      const autoBackwardsSyncToggle = document.getElementById("autoBackwardsSyncToggle");
      if (showSheetBtn) {
        showSheetBtn.disabled = false;
        showSheetBtn.style.display = "inline-block";
        showSheetBtn.style.width = "auto";
        showSheetBtn.style.height = "auto";
        showSheetBtn.style.padding = "8px 16px";
        showSheetBtn.style.margin = "5px";
        showSheetBtn.style.visibility = "visible";
      }
      renderFromCache().then(() => {
        checkLoginStatus();
      }).catch((e) => {
        console.warn("Error rendering from cache:", e);
        checkLoginStatus();
      });
      setTimeout(() => {
        if (!mainSection.classList.contains("hidden")) {
          console.log("Main section already visible");
          return;
        }
        console.warn("Main section still hidden after 5s - checking storage one more time...");
        browserAPI.storage.local.get(["diceCloudToken", "diceCloudUserId", "characterProfiles"]).then((result) => {
          console.log("Storage check:", {
            hasToken: !!result.diceCloudToken,
            hasUserId: !!result.diceCloudUserId,
            hasProfiles: !!result.characterProfiles,
            profileCount: result.characterProfiles ? Object.keys(result.characterProfiles).length : 0
          });
          if (result.diceCloudToken || result.characterProfiles) {
            console.log("Found data in storage - forcing main section to show");
            showMainSection();
          } else {
            console.log("No data in storage - login screen is correct");
            console.log("Please visit DiceCloud and log in, then refresh this popup");
          }
        }).catch((err) => {
          console.error("Storage check failed:", err);
        });
      }, 5e3);
      async function renderFromCache() {
        try {
          console.log("renderFromCache: Checking storage for auth data...");
          const result = await storage.get(["diceCloudToken", "username", "characterProfiles", "activeCharacterId", "tokenExpires"]);
          console.log("renderFromCache: Storage result:", result);
          if (!result.diceCloudToken) {
            console.log("renderFromCache: No token found, showing login section");
            showLoginSection();
            return;
          }
          showMainSection();
          if (result.username) {
            const userLabel = document.getElementById("usernameLabel");
            if (userLabel)
              userLabel.textContent = result.username;
          }
          const profiles = result.characterProfiles || {};
          const characterIds = Object.keys(profiles).filter((id) => profiles[id].type !== "rollcloudPlayer");
          if (characterIds.length > 0) {
            characterSelect.innerHTML = "";
            characterIds.forEach((id) => {
              const char = profiles[id];
              const option = document.createElement("option");
              option.value = id;
              option.textContent = `${char.name || "Unknown"} (${char.class || "No Class"} ${char.level || "?"})`;
              if (id === result.activeCharacterId)
                option.selected = true;
              characterSelect.appendChild(option);
            });
            characterSelector.classList.remove("hidden");
            if (result.activeCharacterId && profiles[result.activeCharacterId]) {
              displayCharacterData(profiles[result.activeCharacterId]);
            } else {
              clearCharacterDisplay();
            }
          } else {
            characterSelect.innerHTML = '<option value="">No characters synced</option>';
            characterSelector.classList.add("hidden");
            clearCharacterDisplay();
          }
        } catch (error) {
          debug.warn("Failed to render from cache:", error);
          throw error;
        }
      }
      debug.log("Supabase availability check:", typeof SupabaseTokenManager !== "undefined" ? "Available" : "Not available");
      if (typeof SupabaseTokenManager !== "undefined") {
        const testManager = new SupabaseTokenManager();
        debug.log("Generated user ID:", testManager.generateUserId());
      }
      browserAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === "dataSynced") {
          debug.log("Received data sync notification:", message);
          loadCharacterData();
          showSuccess(`${message.characterName} synced successfully!`);
        }
      });
      let lastCharacterCount = 0;
      setInterval(async () => {
        try {
          const result = await browserAPI.storage.local.get(["characterProfiles"]);
          const profiles = result.characterProfiles || {};
          const currentCount = Object.keys(profiles).filter((id) => profiles[id].type !== "rollcloudPlayer").length;
          if (currentCount > lastCharacterCount) {
            debug.log("Detected new character data via polling");
            loadCharacterData();
            showSuccess("New character data detected!");
          }
          lastCharacterCount = currentCount;
        } catch (error) {
        }
      }, 5e3);
      setInterval(async () => {
        try {
          if (typeof SupabaseTokenManager !== "undefined") {
            const supabaseManager = new SupabaseTokenManager();
            const sessionCheck = await supabaseManager.checkSessionValidity();
            if (!sessionCheck.valid) {
              debug.log("Session conflict detected via polling, logging out:", sessionCheck.reason);
              await handleSessionConflict(sessionCheck);
              showLoginSection();
            }
          }
        } catch (error) {
          debug.error("Error in periodic session check:", error);
        }
      }, 1e4);
      autoConnectBtn.addEventListener("click", handleAutoConnect);
      usernameLoginForm.addEventListener("submit", handleUsernameLogin);
      const debugSkipLoginBtn = document.getElementById("debugSkipLoginBtn");
      if (debugSkipLoginBtn) {
        debugSkipLoginBtn.addEventListener("click", () => {
          console.log("Debug: Forcing main section to show");
          showMainSection();
        });
      }
      logoutBtn.addEventListener("click", handleLogout);
      characterSelect.addEventListener("change", handleCharacterChange);
      syncBtn.addEventListener("click", handleSync);
      if (showSheetBtn) {
        showSheetBtn.addEventListener("click", handleShowSheet);
      } else {
        debug.error("showSheetBtn not found!");
      }
      if (howToBtn) {
        howToBtn.addEventListener("click", handleHowTo);
      }
      if (syncCharacterToCloudBtn) {
        syncCharacterToCloudBtn.addEventListener("click", handleSyncCharacterToCloud);
      }
      if (clearLocalBtn) {
        clearLocalBtn.addEventListener("click", handleClearLocal);
      }
      if (clearCloudBtn) {
        clearCloudBtn.addEventListener("click", handleClearCloud);
      }
      if (settingsBtn && settingsMenu) {
        settingsBtn.addEventListener("click", toggleSettingsMenu);
        document.addEventListener("click", (event) => {
          if (!settingsBtn.contains(event.target) && !settingsMenu.contains(event.target)) {
            settingsMenu.classList.add("hidden");
          }
        });
      }
      if (exportBtn) {
        exportBtn.addEventListener("click", handleExport);
      }
      if (importBtn && importFile) {
        importBtn.addEventListener("click", () => importFile.click());
        importFile.addEventListener("change", handleImport);
      }
      if (cloudSyncBtn) {
        cloudSyncBtn.addEventListener("click", handleCloudSync);
      }
      document.getElementById("closeSlotModal").addEventListener("click", closeSlotModal);
      if (autoBackwardsSyncToggle) {
        loadAutoBackwardsSyncState();
        autoBackwardsSyncToggle.addEventListener("change", handleAutoBackwardsSyncToggle);
      }
      const setupDiscordBtn = document.getElementById("setupDiscordBtn");
      const cancelPairingBtn = document.getElementById("cancelPairingBtn");
      const disconnectDiscordBtn = document.getElementById("disconnectDiscordBtn");
      const testDiscordWebhookBtn = document.getElementById("testDiscordWebhook");
      const checkDiscordIntegrationBtn = document.getElementById("checkDiscordIntegration");
      const checkDiscordIntegrationNotConnectedBtn = document.getElementById("checkDiscordIntegrationNotConnected");
      const saveDiscordWebhookBtn = document.getElementById("saveDiscordWebhook");
      if (setupDiscordBtn) {
        loadDiscordConnectionState();
        checkDiscordResyncPrompt();
        setupDiscordBtn.addEventListener("click", handleSetupDiscord);
        if (cancelPairingBtn)
          cancelPairingBtn.addEventListener("click", handleCancelPairing);
        if (disconnectDiscordBtn)
          disconnectDiscordBtn.addEventListener("click", handleDisconnectDiscord);
        if (testDiscordWebhookBtn)
          testDiscordWebhookBtn.addEventListener("click", handleTestDiscordWebhook);
        if (checkDiscordIntegrationBtn)
          checkDiscordIntegrationBtn.addEventListener("click", handleCheckDiscordIntegration);
        if (checkDiscordIntegrationNotConnectedBtn)
          checkDiscordIntegrationNotConnectedBtn.addEventListener("click", handleCheckDiscordIntegration);
        if (saveDiscordWebhookBtn)
          saveDiscordWebhookBtn.addEventListener("click", handleSaveDiscordWebhook);
      }
      async function checkDiscordResyncPrompt() {
        try {
          const stored = await browserAPI.storage.local.get(["requireDiscordResync"]);
          if (stored && stored.requireDiscordResync) {
            const prompt = document.getElementById("discordResyncPrompt");
            if (prompt)
              prompt.style.display = "block";
            const resyncBtn = document.getElementById("discordResyncBtn");
            const dismissBtn = document.getElementById("discordDismissResyncBtn");
            if (resyncBtn)
              resyncBtn.addEventListener("click", async () => {
                try {
                  await browserAPI.storage.local.remove("requireDiscordResync");
                } catch (e) {
                  console.warn("Failed to clear requireDiscordResync:", e);
                }
                if (prompt)
                  prompt.style.display = "none";
                handleSetupDiscord();
              });
            if (dismissBtn)
              dismissBtn.addEventListener("click", async () => {
                try {
                  await browserAPI.storage.local.remove("requireDiscordResync");
                } catch (e) {
                  console.warn("Failed to clear requireDiscordResync:", e);
                }
                if (prompt)
                  prompt.style.display = "none";
              });
          }
        } catch (error) {
          console.warn("Error checking discord resync prompt:", error);
        }
      }
      async function checkLoginStatus() {
        try {
          debug.log("Checking login status...");
          if (typeof SupabaseTokenManager !== "undefined") {
            const supabaseManager = new SupabaseTokenManager();
            const sessionCheck = await supabaseManager.checkSessionValidity();
            if (!sessionCheck.valid) {
              debug.log("Session conflict detected, logging out:", sessionCheck.reason);
              await handleSessionConflict(sessionCheck);
              showLoginSection();
              return;
            }
          }
          const response = await Promise.race([
            browserAPI.runtime.sendMessage({ action: "checkLoginStatus" }),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Service worker timeout")), 3e3))
          ]);
          debug.log("Login status response:", response);
          if (response.success && response.loggedIn) {
            showMainSection();
          } else {
            debug.log("Background script says not logged in, checking storage directly...");
            try {
              const result = await storage.get(["diceCloudToken", "username", "tokenExpires"]);
              debug.log("Direct storage check result:", result);
              if (result.diceCloudToken) {
                debug.log("Found token in storage, showing main section");
                showMainSection();
              } else {
                debug.log("No token found in storage, checking Supabase...");
                const { explicitlyLoggedOut } = await storage.get("explicitlyLoggedOut");
                if (explicitlyLoggedOut) {
                  debug.log("Skipping Supabase restoration: user explicitly logged out");
                  showLoginSection();
                  return;
                }
                try {
                  if (typeof SupabaseTokenManager !== "undefined") {
                    debug.log("Attempting to retrieve token from Supabase...");
                    const supabaseManager = new SupabaseTokenManager();
                    const userId = supabaseManager.generateUserId();
                    debug.log("Using user ID for Supabase lookup:", userId);
                    const supabaseResult = await supabaseManager.retrieveToken();
                    debug.log("Supabase retrieval result:", supabaseResult);
                    if (supabaseResult.success) {
                      debug.log("Found token in Supabase, restoring to local storage...");
                      await storage.set({
                        diceCloudToken: supabaseResult.token,
                        username: supabaseResult.username,
                        tokenExpires: supabaseResult.tokenExpires,
                        diceCloudUserId: supabaseResult.userId,
                        authId: supabaseResult.authId || supabaseResult.userId
                      });
                      await storage.remove("explicitlyLoggedOut");
                      const localProfiles = await storage.get(["profiles"]);
                      if (localProfiles.profiles) {
                        await storage.set({
                          profiles: localProfiles.profiles
                        });
                      }
                      debug.log("Token and data restored from Supabase to local storage");
                      showMainSection();
                    } else {
                      debug.log("No token found in Supabase");
                      showLoginSection();
                    }
                  } else {
                    debug.log("Supabase not available, showing login");
                    showLoginSection();
                  }
                } catch (error) {
                  debug.error("Error retrieving from Supabase:", error);
                  showLoginSection();
                }
              }
            } catch (storageError) {
              debug.error("Storage check failed:", storageError);
              showLoginSection();
            }
          }
        } catch (error) {
          debug.error("Error checking login status:", error);
          try {
            const result = await browserAPI.storage.local.get(["diceCloudToken", "username", "tokenExpires"]);
            debug.log("Direct storage check result (error fallback):", result);
            if (result.diceCloudToken) {
              debug.log("Found token in storage, showing main section");
              showMainSection();
            } else {
              debug.log("No token found in storage, checking Supabase...");
              const { explicitlyLoggedOut } = await browserAPI.storage.local.get("explicitlyLoggedOut");
              if (explicitlyLoggedOut) {
                debug.log("Skipping Supabase restoration (error fallback): user explicitly logged out");
                showLoginSection();
                return;
              }
              try {
                if (typeof SupabaseTokenManager !== "undefined") {
                  const supabaseManager = new SupabaseTokenManager();
                  const supabaseResult = await supabaseManager.retrieveToken();
                  if (supabaseResult.success) {
                    debug.log("Found token in Supabase (error fallback), restoring to local storage...");
                    await browserAPI.storage.local.set({
                      diceCloudToken: supabaseResult.token,
                      username: supabaseResult.username,
                      tokenExpires: supabaseResult.tokenExpires
                    });
                    await browserAPI.storage.local.remove("explicitlyLoggedOut");
                    showMainSection();
                  } else {
                    debug.log("No token found in Supabase, showing login");
                    showLoginSection();
                  }
                } else {
                  debug.log("Supabase not available, showing login");
                  showLoginSection();
                }
              } catch (supabaseError) {
                debug.error("Supabase check failed:", supabaseError);
                showLoginSection();
              }
            }
          } catch (storageError) {
            debug.error("Storage check failed:", storageError);
            showLoginSection();
          }
        }
      }
      async function handleSessionConflict(sessionCheck) {
        try {
          debug.log("Handling session conflict:", sessionCheck);
          await browserAPI.storage.local.remove([
            "diceCloudToken",
            "username",
            "tokenExpires",
            "diceCloudUserId",
            "authId",
            "currentSessionId",
            "sessionStartTime"
          ]);
          let conflictMessage = "You have been logged out because RollCloud was opened in a different browser.";
          if (sessionCheck.reason === "conflict_detected" && sessionCheck.conflict) {
            const conflict = sessionCheck.conflict.conflictingSession;
            const detectedTime = new Date(conflict.detectedAt).toLocaleString();
            if (conflict.username && conflict.browserInfo) {
              const browserName = conflict.browserInfo.userAgent.includes("Chrome") ? "Chrome" : conflict.browserInfo.userAgent.includes("Firefox") ? "Firefox" : conflict.browserInfo.userAgent.includes("Edge") ? "Edge" : "another browser";
              conflictMessage = `You have been logged out because RollCloud was opened in ${browserName} as "${conflict.username}" at ${detectedTime}.`;
            }
          } else if (sessionCheck.reason === "token_mismatch") {
            conflictMessage = "You have been logged out because your login session was invalidated by another device.";
          } else if (sessionCheck.reason === "session_not_found") {
            conflictMessage = "Your session has expired. Please log in again.";
          }
          showLoginError(conflictMessage);
          if (typeof SupabaseTokenManager !== "undefined") {
            const supabaseManager = new SupabaseTokenManager();
            await supabaseManager.clearConflictInfo();
          }
          debug.log("Session conflict handled, user logged out");
        } catch (error) {
          debug.error("Error handling session conflict:", error);
          showLoginError("You have been logged out. Please log in again.");
        }
      }
      function showLoginSection() {
        loginSection.classList.remove("hidden");
        mainSection.classList.add("hidden");
      }
      function showMainSection() {
        loginSection.classList.add("hidden");
        mainSection.classList.remove("hidden");
        loadCharacterData();
        showDiscordNotConnected();
      }
      async function handleAutoConnect() {
        try {
          autoConnectBtn.disabled = true;
          autoConnectBtn.textContent = "Checking...";
          hideLoginError();
          if (!browserAPI || !browserAPI.tabs || typeof browserAPI.tabs.query !== "function") {
            showLoginError("Extension error: tabs API not available. Please reload the extension.");
            return;
          }
          const [activeTab] = await browserAPI.tabs.query({ active: true, currentWindow: true });
          let dicecloudTab = null;
          if (activeTab && activeTab.url && activeTab.url.includes("dicecloud.com")) {
            dicecloudTab = activeTab;
            debug.log("Using current active DiceCloud tab");
          } else {
            const tabs = await browserAPI.tabs.query({ url: "https://dicecloud.com/*" });
            if (tabs.length > 0) {
              dicecloudTab = tabs[0];
              debug.log("Found DiceCloud tab:", dicecloudTab.id);
            }
          }
          if (dicecloudTab) {
            autoConnectBtn.textContent = "Capturing token...";
            try {
              console.log("About to send message to tab:", dicecloudTab.id);
              debug.log("About to send message to tab:", dicecloudTab.id);
              const response = await new Promise((resolve) => {
                browserAPI.runtime.sendMessage({
                  action: "extractAuthToken",
                  tabId: dicecloudTab.id
                }, (response2) => {
                  console.log("Received callback response:", response2);
                  debug.log("Received callback response:", response2);
                  const actualResponse = response2.success ? response2.data : response2;
                  console.log("Actual response object:", actualResponse);
                  debug.log("Actual response object:", actualResponse);
                  resolve(actualResponse);
                });
              });
              console.log("Received Promise response:", response);
              debug.log("Received Promise response:", response);
              debug.log("Token capture response:", response);
              console.log("Token capture response (console):", response);
              if (response && response.success && response.token) {
                try {
                  debug.log("Storing token directly in storage...");
                  const storageData = {
                    diceCloudToken: response.token,
                    diceCloudUserId: response.userId,
                    tokenExpires: response.tokenExpires,
                    username: response.username,
                    authId: response.authId
                  };
                  await browserAPI.storage.local.set(storageData);
                  await browserAPI.storage.local.remove("explicitlyLoggedOut");
                  debug.log("Token stored successfully in direct storage:", storageData);
                  try {
                    if (typeof SupabaseTokenManager !== "undefined") {
                      const supabaseManager = new SupabaseTokenManager();
                      const supabaseResult = await supabaseManager.storeToken({
                        token: response.token,
                        userId: response.userId,
                        tokenExpires: response.tokenExpires,
                        username: response.username,
                        // Display username
                        authId: response.authId
                        // Auth ID for database
                      });
                      if (supabaseResult.success) {
                        debug.log("Token also stored in Supabase for cross-session persistence");
                      } else {
                        debug.log("Supabase storage failed (non-critical):", supabaseResult.error);
                      }
                    }
                  } catch (supabaseError) {
                    debug.log("Supabase not available (non-critical):", supabaseError);
                  }
                  hideLoginError();
                  showMainSection();
                  loadCharacterData();
                } catch (storageError) {
                  debug.error("Direct storage failed:", storageError);
                  showLoginError("Failed to save login. Please try again.");
                  return;
                }
              } else {
                showLoginError("Please log in to DiceCloud, then click the button again.");
                try {
                  if (browserAPI && browserAPI.tabs && typeof browserAPI.tabs.update === "function") {
                    await browserAPI.tabs.update(dicecloudTab.id, { active: true });
                  }
                } catch (tabError) {
                  debug.log("Could not focus DiceCloud tab:", tabError.message);
                }
              }
            } catch (error) {
              debug.error("Error capturing token:", error);
              showLoginError("Error: " + error.message);
            }
          } else {
            autoConnectBtn.textContent = "Opening DiceCloud...";
            try {
              if (browserAPI && browserAPI.tabs && typeof browserAPI.tabs.create === "function") {
                await browserAPI.tabs.create({
                  url: "https://dicecloud.com",
                  active: true
                });
                showLoginError("DiceCloud opened in new tab. Log in, then click this button again.");
              } else {
                showLoginError("Cannot open DiceCloud tab. Please open https://dicecloud.com manually, log in, and try again.");
              }
            } catch (tabError) {
              debug.error("Could not create DiceCloud tab:", tabError);
              showLoginError("Cannot open DiceCloud tab. Please open https://dicecloud.com manually, log in, and try again.");
            }
          }
        } catch (error) {
          debug.error("Auto-connect error:", error);
          showLoginError("Error: " + error.message);
        } finally {
          autoConnectBtn.disabled = false;
          autoConnectBtn.textContent = "Connect with DiceCloud";
        }
      }
      async function handleUsernameLogin(event) {
        event.preventDefault();
        const username = usernameInput.value.trim();
        const password = passwordInput.value;
        if (!username || !password) {
          showLoginError("Please enter both username and password");
          return;
        }
        try {
          usernameLoginBtn.disabled = true;
          usernameLoginBtn.textContent = "Logging in...";
          hideLoginError();
          const response = await browserAPI.runtime.sendMessage({
            action: "loginToDiceCloud",
            username,
            password
          });
          if (response.success) {
            usernameLoginForm.reset();
            showMainSection();
            loadCharacterData();
          } else {
            showLoginError(response.error || "Login failed");
          }
        } catch (error) {
          debug.error("Login error:", error);
          showLoginError("Login failed: " + error.message);
        } finally {
          usernameLoginBtn.disabled = false;
          usernameLoginBtn.textContent = "Login to DiceCloud";
        }
      }
      async function handleLogout() {
        try {
          try {
            if (typeof SupabaseTokenManager !== "undefined") {
              await SupabaseTokenManager.deleteToken();
            }
          } catch (supabaseError) {
            debug.log("Supabase not available for logout (non-critical):", supabaseError);
          }
          await browserAPI.runtime.sendMessage({ action: "logout" });
          showLoginSection();
          clearCharacterDisplay();
          showDiscordNotConnected();
        } catch (error) {
          debug.error("Logout error:", error);
        }
      }
      function showLoginError(message) {
        loginError.textContent = message;
        loginError.classList.remove("hidden");
      }
      function hideLoginError() {
        loginError.classList.add("hidden");
        loginError.textContent = "";
      }
      async function loadCharacterData() {
        try {
          const profilesResponse = await browserAPI.runtime.sendMessage({ action: "getAllCharacterProfiles" });
          const profiles = profilesResponse.success ? profilesResponse.profiles : {};
          const storageResult = await browserAPI.storage.local.get(["activeCharacterId"]);
          const activeCharacterId = storageResult.activeCharacterId;
          let activeCharacter = null;
          if (activeCharacterId && profiles[activeCharacterId]) {
            activeCharacter = profiles[activeCharacterId];
          } else {
            const activeResponse = await browserAPI.runtime.sendMessage({ action: "getCharacterData" });
            activeCharacter = activeResponse.success ? activeResponse.data : null;
          }
          const characterIds = Object.keys(profiles).filter(
            (id) => profiles[id].type !== "rollcloudPlayer"
          );
          if (characterIds.length > 0) {
            characterSelect.innerHTML = "";
            characterIds.forEach((id) => {
              const char = profiles[id];
              const option = document.createElement("option");
              option.value = id;
              option.textContent = `${char.name || "Unknown"} (${char.class || "No Class"} ${char.level || "?"})`;
              if (id === activeCharacterId) {
                option.selected = true;
              }
              characterSelect.appendChild(option);
            });
            characterSelector.classList.remove("hidden");
            if (activeCharacter) {
              syncCharacterToCloudBtn.classList.remove("hidden");
            } else {
              syncCharacterToCloudBtn.classList.add("hidden");
            }
          } else {
            characterSelect.innerHTML = '<option value="">No characters synced</option>';
            characterSelector.classList.add("hidden");
            syncCharacterToCloudBtn.classList.add("hidden");
          }
          if (activeCharacter) {
            displayCharacterData(activeCharacter);
          } else {
            clearCharacterDisplay();
          }
        } catch (error) {
          debug.error("Error loading character data:", error);
          clearCharacterDisplay();
        }
      }
      async function handleCharacterChange() {
        try {
          const selectedId = characterSelect.value;
          if (!selectedId) {
            syncCharacterToCloudBtn.classList.add("hidden");
            return;
          }
          syncCharacterToCloudBtn.classList.remove("hidden");
          if (selectedId.startsWith("db-")) {
            const profilesResponse = await browserAPI.runtime.sendMessage({ action: "getAllCharacterProfiles" });
            const profiles = profilesResponse.success ? profilesResponse.profiles : {};
            const dbChar = profiles[selectedId];
            if (dbChar) {
              await browserAPI.runtime.sendMessage({
                action: "storeCharacterData",
                data: dbChar,
                slotId: selectedId
              });
            }
          }
          await browserAPI.runtime.sendMessage({
            action: "setActiveCharacter",
            characterId: selectedId
          });
          await loadCharacterData();
          showSuccess("Switched to selected character");
        } catch (error) {
          debug.error("Error changing character:", error);
          showError("Failed to switch character");
        }
      }
      function displayCharacterData(data) {
        statusIcon.textContent = "";
        statusText.textContent = "Character data synced";
        characterInfo.classList.remove("hidden");
        charName.textContent = data.name || "-";
        charLevel.textContent = data.level || "-";
        charClass.textContent = data.class || "-";
        charRace.textContent = data.race || "-";
        showSheetBtn.disabled = false;
        if (clearLocalBtn)
          clearLocalBtn.disabled = false;
        if (clearCloudBtn)
          clearCloudBtn.disabled = false;
      }
      function clearCharacterDisplay() {
        statusIcon.textContent = "";
        statusText.textContent = "No character data synced";
        characterInfo.classList.add("hidden");
        charName.textContent = "-";
        charLevel.textContent = "-";
        charClass.textContent = "-";
        charRace.textContent = "-";
        showSheetBtn.disabled = false;
        if (clearLocalBtn)
          clearLocalBtn.disabled = false;
        if (clearCloudBtn)
          clearCloudBtn.disabled = false;
      }
      async function handleSync() {
        try {
          syncBtn.disabled = true;
          syncBtn.textContent = "Refreshing...";
          statusIcon.textContent = "";
          statusText.textContent = "Refreshing characters...";
          await refreshFromLocalStorage();
          await refreshFromDatabase();
          await loadCharacterData();
          showSuccess("Characters refreshed successfully!");
        } catch (error) {
          debug.error("Error refreshing characters:", error);
          showError("Error: " + error.message);
        } finally {
          syncBtn.disabled = false;
          syncBtn.textContent = "Refresh Characters";
        }
      }
      async function refreshFromLocalStorage() {
        try {
          const profilesResponse = await browserAPI.runtime.sendMessage({ action: "getAllCharacterProfiles" });
          const profiles = profilesResponse.success ? profilesResponse.profiles : {};
          const characterCount = Object.keys(profiles).filter(
            (id) => profiles[id].type !== "rollcloudPlayer"
          ).length;
          console.log(`Found ${characterCount} characters in local storage`);
          return profiles;
        } catch (error) {
          console.error("Error refreshing from local storage:", error);
          throw error;
        }
      }
      async function refreshFromDatabase() {
        try {
          if (typeof SupabaseTokenManager === "undefined") {
            console.log("Cloud sync not available, skipping database refresh");
            return;
          }
          const supabaseManager = new SupabaseTokenManager();
          const result = await browserAPI.storage.local.get(["diceCloudToken", "username", "tokenExpires", "diceCloudUserId", "authId"]);
          if (!result.diceCloudToken) {
            console.log("No token found, skipping database refresh");
            return;
          }
          const supabaseResult = await supabaseManager.storeToken({
            token: result.diceCloudToken,
            userId: result.diceCloudUserId,
            tokenExpires: result.tokenExpires,
            username: result.username || "DiceCloud User",
            authId: result.authId || result.diceCloudUserId
          });
          if (supabaseResult.success) {
            console.log("Account data refreshed to cloud");
            const characterData = await supabaseManager.getCharacterData(result.diceCloudUserId);
            if (characterData.success && characterData.characters) {
              console.log(`Pulled ${Object.keys(characterData.characters).length} characters from cloud`);
              await mergeCloudDataToLocal(characterData.characters);
            }
          } else {
            console.error("Failed to refresh account to cloud:", supabaseResult.error);
          }
        } catch (error) {
          console.error("Error refreshing from database:", error);
        }
      }
      async function mergeCloudDataToLocal(cloudCharacters) {
        try {
          const localResponse = await browserAPI.runtime.sendMessage({ action: "getAllCharacterProfiles" });
          const localProfiles = localResponse.success ? localResponse.profiles : {};
          for (const [characterId, cloudData] of Object.entries(cloudCharacters)) {
            if (!localProfiles[characterId]) {
              await browserAPI.runtime.sendMessage({
                action: "storeCharacterData",
                data: cloudData.characterData,
                slotId: characterId
              });
              console.log(`Added cloud character ${characterId} to local storage`);
            }
          }
        } catch (error) {
          console.error("Error merging cloud data:", error);
        }
      }
      async function showSlotSelectionModal(tab) {
        const modal = document.getElementById("slotModal");
        const slotGrid = document.getElementById("slotGrid");
        const profilesResponse = await browserAPI.runtime.sendMessage({ action: "getAllCharacterProfiles" });
        const profiles = profilesResponse.success ? profilesResponse.profiles : {};
        slotGrid.innerHTML = "";
        const MAX_SLOTS = 10;
        for (let i = 1; i <= MAX_SLOTS; i++) {
          const slotId = `slot-${i}`;
          const existingChar = profiles[slotId];
          const slotCard = document.createElement("div");
          slotCard.className = existingChar ? "slot-card" : "slot-card empty";
          slotCard.dataset.slotId = slotId;
          if (existingChar) {
            slotCard.innerHTML = `
          <div class="slot-header">
            <span class="slot-number">Slot ${i}</span>
            <span class="slot-badge occupied">Occupied</span>
          </div>
          <div class="slot-info">
            <strong>${existingChar.name || "Unknown"}</strong>
          </div>
          <div class="slot-details">
            ${existingChar.class || "No Class"} ${existingChar.level || "?"} \u2022 ${existingChar.race || "Unknown Race"}
          </div>
        `;
          } else {
            slotCard.innerHTML = `
          <div class="slot-header">
            <span class="slot-number">Slot ${i}</span>
            <span class="slot-badge empty">Empty</span>
          </div>
          <div class="slot-info empty-text">
            Click to save character here
          </div>
        `;
          }
          slotCard.addEventListener("click", () => handleSlotSelection(slotId, tab));
          slotGrid.appendChild(slotCard);
        }
        modal.classList.remove("hidden");
      }
      function closeSlotModal() {
        const modal = document.getElementById("slotModal");
        modal.classList.add("hidden");
      }
      async function handleSlotSelection(slotId, tab) {
        try {
          closeSlotModal();
          syncBtn.disabled = true;
          syncBtn.textContent = "Syncing...";
          statusIcon.textContent = "";
          statusText.textContent = "Syncing from Dice Cloud...";
          const response = await browserAPI.tabs.sendMessage(tab.id, {
            action: "syncCharacter",
            slotId
          });
          if (response && response.success) {
            await loadCharacterData();
            showSuccess(`Character synced to ${slotId.replace("slot-", "Slot ")}!`);
          } else {
            showError(response?.error || "Failed to sync character data");
          }
        } catch (error) {
          debug.error("Error syncing character:", error);
          showError("Error: " + error.message);
        } finally {
          syncBtn.disabled = false;
          syncBtn.textContent = "Sync from Dice Cloud";
        }
      }
      async function handleShowSheet() {
        try {
          showSheetBtn.disabled = true;
          showSheetBtn.textContent = "Opening...";
          const [tab] = await browserAPI.tabs.query({ active: true, currentWindow: true });
          if (!tab.url || !tab.url.includes("roll20.net")) {
            showError("Please navigate to Roll20 first");
            showSheetBtn.disabled = false;
            showSheetBtn.textContent = "Show Character Sheet";
            return;
          }
          const profilesResponse = await browserAPI.runtime.sendMessage({ action: "getAllCharacterProfiles" });
          const profiles = profilesResponse.success ? profilesResponse.profiles : {};
          const hasCharacters = Object.keys(profiles).some(
            (key) => profiles[key].type !== "rollcloudPlayer"
          );
          if (!hasCharacters) {
            const userConfirmed = confirm("No character data found.\n\nWould you like to open GM mode instead?");
            if (!userConfirmed) {
              showSheetBtn.disabled = false;
              showSheetBtn.textContent = "Show Character Sheet";
              return;
            }
          }
          const messagePromise = browserAPI.tabs.sendMessage(tab.id, { action: "showCharacterSheet" });
          const timeoutPromise = new Promise(
            (_, reject) => setTimeout(() => reject(new Error("Content script timeout - try refreshing Roll20 page")), 5e3)
          );
          const response = await Promise.race([messagePromise, timeoutPromise]);
          if (response && response.success) {
            showSuccess("Character sheet opened!");
          } else if (!hasCharacters) {
            showSuccess("GM mode opened!");
          } else {
            debug.error("Failed to open character sheet:", response);
            showError("Failed to open character sheet");
          }
        } catch (error) {
          debug.error("Error showing character sheet:", error);
          if (error.message && error.message.includes("timeout")) {
            showError("Roll20 content script not responding. Try refreshing the page.");
          } else if (error.message && error.message.includes("not find")) {
            showError("Roll20 content script not loaded. Try refreshing the page.");
          } else {
            showError("Error: " + error.message);
          }
        } finally {
          showSheetBtn.disabled = false;
          showSheetBtn.textContent = "Show Character Sheet";
        }
      }
      function toggleSettingsMenu(event) {
        event.stopPropagation();
        settingsMenu.classList.toggle("hidden");
      }
      function handleHowTo() {
        if (typeof browser !== "undefined" && browser.runtime && browser.runtime.openOptionsPage) {
          browser.runtime.openOptionsPage();
        } else if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.openOptionsPage) {
          chrome.runtime.openOptionsPage();
        } else {
          const welcomeUrl = browserAPI.runtime.getURL("src/options/welcome.html");
          browserAPI.tabs.create({ url: welcomeUrl });
        }
      }
      async function handleSyncCharacterToCloud() {
        try {
          syncCharacterToCloudBtn.disabled = true;
          syncCharacterToCloudBtn.textContent = "Syncing...";
          const selectedId = characterSelect.value;
          if (!selectedId) {
            showError("No character selected");
            return;
          }
          const profilesResponse = await browserAPI.runtime.sendMessage({ action: "getAllCharacterProfiles" });
          const profiles = profilesResponse.success ? profilesResponse.profiles : {};
          let characterData = profiles[selectedId];
          if (!characterData) {
            showError("Character data not found");
            return;
          }
          if (characterData.source === "database" && characterData._fullData) {
            const fullData = characterData._fullData.raw_dicecloud_data;
            if (fullData && typeof fullData === "object") {
              debug.log("Using full character data from database raw_dicecloud_data");
              characterData = {
                ...fullData,
                source: "database",
                lastUpdated: characterData.lastUpdated || characterData._fullData.updated_at
              };
            } else {
              debug.warn("Database profile missing raw_dicecloud_data, using summary only");
            }
          }
          const loginStatus = await browserAPI.runtime.sendMessage({ action: "checkLoginStatus" });
          const dicecloudUserId = loginStatus.userId;
          debug.log("Syncing character to cloud:", {
            characterId: selectedId,
            characterName: characterData.name,
            dicecloudUserId
          });
          const result = await browserAPI.runtime.sendMessage({
            action: "syncCharacterToCloud",
            characterData: {
              ...characterData,
              id: selectedId,
              dicecloudUserId,
              // Include DiceCloud user ID
              userId: dicecloudUserId
              // Also as userId for backwards compatibility
            }
          });
          if (result.success) {
            showSuccess("Character synced to cloud!");
          } else {
            showError("Cloud sync failed: " + (result.error || "Unknown error"));
          }
          if (result && result.success) {
            const characterSelector2 = document.getElementById("characterSelector");
            const syncBtn2 = document.getElementById("syncBtn");
            if (characterSelector2) {
              characterSelector2.style.border = "";
              characterSelector2.style.boxShadow = "";
            }
            if (syncBtn2) {
              syncBtn2.style.border = "";
              syncBtn2.style.boxShadow = "";
            }
            await showDiscordNotConnected();
            showSuccess("Character synced successfully! You can now set up Discord.");
          }
        } catch (error) {
          debug.error("Error syncing character to cloud:", error);
          showError("Cloud sync error: " + error.message);
        } finally {
          syncCharacterToCloudBtn.disabled = false;
          syncCharacterToCloudBtn.textContent = "Sync Character to Cloud";
        }
      }
      async function handleClearLocal() {
        try {
          const selectedId = characterSelect.value;
          const characterName = charName.textContent || "this character";
          if (selectedId) {
            if (!confirm(`Clear local data for ${characterName}?

This removes the character from this browser only. Cloud data will not be affected.`)) {
              return;
            }
            clearLocalBtn.disabled = true;
            await browserAPI.runtime.sendMessage({
              action: "clearCharacterData",
              characterId: selectedId
            });
            showSuccess("Local character data cleared");
          } else {
            if (!confirm("Clear ALL local character data?\n\nThis removes all characters from this browser. Cloud data will not be affected.")) {
              return;
            }
            clearLocalBtn.disabled = true;
            await browserAPI.runtime.sendMessage({ action: "clearCharacterData" });
            showSuccess("All local character data cleared");
          }
          await loadCharacterData();
        } catch (error) {
          debug.error("Error clearing local data:", error);
          showError("Error clearing local data");
        } finally {
          if (clearLocalBtn)
            clearLocalBtn.disabled = false;
        }
      }
      async function handleClearCloud() {
        try {
          const selectedId = characterSelect.value;
          const characterName = charName.textContent || "this character";
          if (!selectedId) {
            showError("Please select a character to delete from cloud");
            return;
          }
          if (!confirm(`DELETE ${characterName} from cloud?

This permanently removes the character from cloud storage. This action cannot be undone!

Local data will also be removed.`)) {
            return;
          }
          clearCloudBtn.disabled = true;
          clearCloudBtn.textContent = "Deleting...";
          await browserAPI.runtime.sendMessage({
            action: "deleteCharacterFromCloud",
            characterId: selectedId
          });
          await browserAPI.runtime.sendMessage({
            action: "clearCharacterData",
            characterId: selectedId
          });
          showSuccess("Character deleted from cloud and local storage");
          await loadCharacterData();
        } catch (error) {
          debug.error("Error clearing cloud data:", error);
          showError("Error deleting from cloud: " + error.message);
        } finally {
          if (clearCloudBtn) {
            clearCloudBtn.disabled = false;
            clearCloudBtn.textContent = "Clear Cloud Data";
          }
        }
      }
      async function handleExport() {
        try {
          exportBtn.disabled = true;
          exportBtn.textContent = "Exporting...";
          const profilesResponse = await browserAPI.runtime.sendMessage({ action: "getAllCharacterProfiles" });
          const profiles = profilesResponse.success ? profilesResponse.profiles : {};
          const characterProfiles = {};
          for (const [key, value] of Object.entries(profiles)) {
            if (!key.startsWith("rollcloudPlayer")) {
              characterProfiles[key] = value;
            }
          }
          if (Object.keys(characterProfiles).length === 0) {
            showError("No characters to export");
            return;
          }
          const exportData = {
            version: "1.0",
            exportDate: (/* @__PURE__ */ new Date()).toISOString(),
            characters: characterProfiles
          };
          const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `rollcloud-characters-${(/* @__PURE__ */ new Date()).toISOString().split("T")[0]}.json`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          showSuccess(`Exported ${Object.keys(characterProfiles).length} character(s)`);
        } catch (error) {
          debug.error("Error exporting characters:", error);
          showError("Error exporting: " + error.message);
        } finally {
          exportBtn.disabled = false;
          exportBtn.textContent = "Export Characters";
        }
      }
      async function handleImport(event) {
        const file = event.target.files[0];
        if (!file)
          return;
        try {
          importBtn.disabled = true;
          importBtn.textContent = "Importing...";
          const text = await file.text();
          const importData = JSON.parse(text);
          if (!importData.characters || typeof importData.characters !== "object") {
            showError("Invalid import file format");
            return;
          }
          let importedCount = 0;
          for (const [characterId, characterData] of Object.entries(importData.characters)) {
            await browserAPI.runtime.sendMessage({
              action: "storeCharacterData",
              data: characterData,
              slotId: characterId
            });
            importedCount++;
          }
          await loadCharacterData();
          showSuccess(`Imported ${importedCount} character(s)`);
        } catch (error) {
          debug.error("Error importing characters:", error);
          if (error instanceof SyntaxError) {
            showError("Invalid JSON file");
          } else {
            showError("Error importing: " + error.message);
          }
        } finally {
          importBtn.disabled = false;
          importBtn.textContent = "Import Characters";
          event.target.value = "";
        }
      }
      async function handleCloudSync() {
        try {
          cloudSyncBtn.disabled = true;
          cloudSyncBtn.textContent = "Syncing...";
          const result = await browserAPI.storage.local.get(["diceCloudToken", "username", "tokenExpires", "diceCloudUserId", "authId"]);
          if (!result.diceCloudToken) {
            showError("No token to sync. Please log in first.");
            return;
          }
          if (typeof SupabaseTokenManager === "undefined") {
            showError("Cloud sync not available");
            return;
          }
          const supabaseManager = new SupabaseTokenManager();
          debug.log("Manual cloud sync - Browser ID:", supabaseManager.generateUserId());
          const supabaseResult = await supabaseManager.storeToken({
            token: result.diceCloudToken,
            userId: result.diceCloudUserId,
            tokenExpires: result.tokenExpires,
            username: result.username || "DiceCloud User",
            authId: result.authId || result.diceCloudUserId
          });
          if (supabaseResult.success) {
            showSuccess("Token synced to cloud!");
          } else {
            showError("Cloud sync failed: " + (supabaseResult.error || "Unknown error"));
          }
        } catch (error) {
          debug.error("Error syncing to cloud:", error);
          showError("Cloud sync error: " + error.message);
        } finally {
          cloudSyncBtn.disabled = false;
          cloudSyncBtn.textContent = "Sync to Cloud";
        }
      }
      function showSuccess(message) {
        statusIcon.textContent = "";
        statusText.textContent = message;
        setTimeout(() => {
          loadCharacterData();
        }, 2e3);
      }
      function showError(message) {
        statusIcon.textContent = "";
        statusText.textContent = message;
        setTimeout(() => {
          loadCharacterData();
        }, 3e3);
      }
      async function loadAutoBackwardsSyncState() {
        try {
          const result = await browserAPI.storage.local.get(["autoBackwardsSync"]);
          const isEnabled = result.autoBackwardsSync !== false;
          if (autoBackwardsSyncToggle) {
            autoBackwardsSyncToggle.checked = isEnabled;
          }
          debug.log("Auto backwards sync state loaded:", isEnabled);
        } catch (error) {
          debug.error("Error loading auto backwards sync state:", error);
        }
      }
      async function handleAutoBackwardsSyncToggle() {
        try {
          const isEnabled = autoBackwardsSyncToggle.checked;
          await browserAPI.storage.local.set({ autoBackwardsSync: isEnabled });
          const tabs = await browserAPI.tabs.query({ url: "*://app.roll20.net/*" });
          for (const tab of tabs) {
            try {
              await browserAPI.tabs.sendMessage(tab.id, {
                action: "setAutoBackwardsSync",
                enabled: isEnabled
              });
              debug.log("Sent auto backwards sync state to Roll20 tab:", tab.id, isEnabled);
            } catch (error) {
              debug.log("Could not send message to tab:", tab.id, error.message);
            }
          }
          debug.log("Auto backwards sync toggled:", isEnabled);
          const previousText = statusText.textContent;
          const previousIcon = statusIcon.textContent;
          statusIcon.textContent = "";
          statusText.textContent = `Auto backwards sync ${isEnabled ? "enabled" : "disabled"}`;
          setTimeout(() => {
            statusIcon.textContent = previousIcon;
            statusText.textContent = previousText;
          }, 2e3);
        } catch (error) {
          debug.error("Error toggling auto backwards sync:", error);
          showError("Failed to toggle auto backwards sync");
        }
      }
      let pairingPollInterval = null;
      let pairingExpiresAt = null;
      async function loadDiscordConnectionState() {
        try {
          const response = await browserAPI.runtime.sendMessage({ action: "getDiscordWebhook" });
          if (response.success && response.webhookUrl) {
            showDiscordConnected(response.serverName || "Discord Server");
          } else {
            showDiscordNotConnected(true);
          }
        } catch (error) {
          debug.error("Error loading Discord state:", error);
          showDiscordNotConnected(true);
        }
      }
      async function showDiscordNotConnected(skipSessionCheck = false) {
        const discordNotConnected = document.getElementById("discordNotConnected");
        const discordPairing = document.getElementById("discordPairing");
        const discordConnected = document.getElementById("discordConnected");
        if (discordNotConnected)
          discordNotConnected.style.display = "block";
        if (discordPairing)
          discordPairing.style.display = "none";
        if (discordConnected)
          discordConnected.style.display = "none";
        try {
          const setupBtn = document.getElementById("setupDiscordBtn");
          if (setupBtn) {
            if (skipSessionCheck) {
              setupBtn.textContent = "Sync Account";
              setupBtn.title = "Sync your DiceCloud characters first, then set up Discord";
              debug.log("Initial load - forcing sync prompt");
            } else {
              const sessionMatches = await checkIfSessionMatches();
              if (sessionMatches) {
                setupBtn.textContent = "Setup Discord";
                setupBtn.title = "Connect RollCloud to Discord for bot commands";
              } else {
                setupBtn.textContent = "Sync Account";
                setupBtn.title = "Your session has changed. Please sync your DiceCloud characters first, then set up Discord";
              }
            }
          }
        } catch (error) {
          debug.warn("Could not check session status for Discord button:", error);
          const setupBtn = document.getElementById("setupDiscordBtn");
          if (setupBtn) {
            setupBtn.textContent = "Sync Account";
          }
        }
      }
      async function checkIfSessionMatches() {
        try {
          const { currentSessionId } = await browserAPI.storage.local.get(["currentSessionId"]);
          if (!currentSessionId) {
            debug.log("No current session ID - user needs to login");
            return false;
          }
          const supabaseManager = new SupabaseTokenManager();
          const tokenCheck = await supabaseManager.getTokenFromDatabase();
          if (!tokenCheck.success || !tokenCheck.tokenData) {
            debug.log("No auth token found - user needs to login");
            return false;
          }
          const tokenSessionId = tokenCheck.tokenData.session_id;
          if (!tokenSessionId) {
            debug.log("No session ID in auth token - user needs to resync");
            return false;
          }
          const sessionsMatch = currentSessionId === tokenSessionId;
          debug.log("Session check:", {
            current: currentSessionId,
            token: tokenSessionId,
            match: sessionsMatch
          });
          if (sessionsMatch) {
            debug.log("Sessions match - user is properly synced");
            return true;
          } else {
            debug.log("Sessions don't match - user needs to resync");
            return false;
          }
        } catch (error) {
          debug.warn("Error checking session match:", error);
          return false;
        }
      }
      function showDiscordPairing(code) {
        document.getElementById("discordNotConnected").style.display = "none";
        document.getElementById("discordPairing").style.display = "block";
        document.getElementById("discordConnected").style.display = "none";
        document.getElementById("pairingCode").textContent = code;
      }
      function showDiscordConnected(serverName) {
        document.getElementById("discordNotConnected").style.display = "none";
        document.getElementById("discordPairing").style.display = "none";
        document.getElementById("discordConnected").style.display = "block";
        document.getElementById("discordServerName").textContent = serverName || "Discord Server";
      }
      function generatePairingCode() {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let code = "";
        for (let i = 0; i < 6; i++) {
          code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return code;
      }
      async function handleSetupDiscord() {
        try {
          const setupBtn = document.getElementById("setupDiscordBtn");
          setupBtn.disabled = true;
          setupBtn.textContent = "Checking...";
          const sessionMatches = await checkIfSessionMatches();
          if (!sessionMatches) {
            debug.log("Session mismatch detected, syncing current session to cloud...");
            showDiscordStatus("Syncing your account...", "info");
            try {
              const result = await browserAPI.storage.local.get(["diceCloudToken", "username", "tokenExpires", "diceCloudUserId", "authId"]);
              if (!result.diceCloudToken) {
                showDiscordStatus("No active session found. Please log in first.", "error");
                setupBtn.disabled = false;
                setupBtn.textContent = "Sync Account";
                return;
              }
              const supabaseManager = new SupabaseTokenManager();
              const supabaseResult = await supabaseManager.storeToken({
                token: result.diceCloudToken,
                userId: result.diceCloudUserId,
                tokenExpires: result.tokenExpires,
                username: result.username || "DiceCloud User",
                authId: result.authId || result.diceCloudUserId
              });
              if (!supabaseResult.success) {
                showDiscordStatus("Failed to sync account: " + (supabaseResult.error || "Unknown error"), "error");
                setupBtn.disabled = false;
                setupBtn.textContent = "Sync Account";
                return;
              }
              debug.log("Session synced to cloud successfully");
              showDiscordStatus("Account synced! Setting up Discord...", "success");
            } catch (syncError) {
              debug.error("Failed to sync session:", syncError);
              showDiscordStatus("Sync failed: " + syncError.message, "error");
              setupBtn.disabled = false;
              setupBtn.textContent = "Sync Account";
              return;
            }
          }
          setupBtn.textContent = "Setting up...";
          let code = null;
          let installerProvided = false;
          try {
            debug.log("Requesting pairing code from installer...");
            await browserAPI.runtime.sendMessage({ action: "requestPairingCodeFromInstaller" });
            await new Promise((resolve) => setTimeout(resolve, 500));
            const stored = await browserAPI.storage.local.get(["installerPairingCode"]);
            if (stored.installerPairingCode) {
              code = stored.installerPairingCode;
              installerProvided = true;
              debug.log("Using installer-provided pairing code:", code);
              await browserAPI.storage.local.remove(["installerPairingCode"]);
            }
          } catch (e) {
            debug.warn("Could not check for installer pairing code:", e);
          }
          if (!code) {
            code = generatePairingCode();
            debug.log("Generated local pairing code:", code);
          }
          let diceCloudUsername = "Unknown";
          let diceCloudUserId = null;
          try {
            const loginStatus = await browserAPI.runtime.sendMessage({ action: "checkLoginStatus" });
            diceCloudUsername = loginStatus.username || "Unknown";
            diceCloudUserId = loginStatus.userId;
          } catch (e) {
            debug.warn("Could not get DiceCloud user info:", e);
          }
          if (!installerProvided && diceCloudUserId) {
            const storeResult = await browserAPI.runtime.sendMessage({
              action: "createDiscordPairing",
              code,
              username: diceCloudUsername,
              diceCloudUserId
            });
            if (!storeResult.success) {
              throw new Error(storeResult.error || "Failed to create pairing");
            }
          }
          showDiscordPairing(code);
          pairingExpiresAt = Date.now() + 30 * 60 * 1e3;
          startPairingPoll(code);
        } catch (error) {
          debug.error("Discord setup error:", error);
          showDiscordStatus(`Setup failed: ${error.message}`, "error");
          showDiscordNotConnected();
        } finally {
          const setupBtn = document.getElementById("setupDiscordBtn");
          if (setupBtn) {
            setupBtn.disabled = false;
            const sessionMatches = await checkIfSessionMatches();
            if (sessionMatches) {
              setupBtn.textContent = "Setup Discord";
            } else {
              setupBtn.textContent = "Sync Account";
            }
          }
        }
      }
      function startPairingPoll(code) {
        const updateCountdown = () => {
          const remaining = Math.max(0, Math.floor((pairingExpiresAt - Date.now()) / 1e3));
          const mins = Math.floor(remaining / 60);
          const secs = remaining % 60;
          const countdownEl = document.getElementById("pairingCountdown");
          if (countdownEl) {
            countdownEl.textContent = `(${mins}:${secs.toString().padStart(2, "0")})`;
          }
          if (remaining <= 0) {
            handleCancelPairing();
            showDiscordStatus("Pairing expired. Please try again.", "error");
          }
        };
        pairingPollInterval = setInterval(async () => {
          updateCountdown();
          try {
            const result = await browserAPI.runtime.sendMessage({
              action: "checkDiscordPairing",
              code
            });
            debug.log("Pairing check result:", {
              success: result.success,
              connected: result.connected,
              hasWebhookUrl: !!result.webhookUrl,
              webhookUrlPreview: result.webhookUrl ? `${result.webhookUrl.substring(0, 50)}...` : "(empty)",
              serverName: result.serverName,
              pairingId: result.pairingId
            });
            if (result.success && result.connected && result.webhookUrl) {
              clearInterval(pairingPollInterval);
              pairingPollInterval = null;
              debug.log("Saving Discord webhook from pairing:", {
                webhookUrl: result.webhookUrl ? `${result.webhookUrl.substring(0, 50)}...` : "(empty)",
                serverName: result.serverName,
                pairingId: result.pairingId
              });
              const setResult = await browserAPI.runtime.sendMessage({
                action: "setDiscordWebhook",
                webhookUrl: result.webhookUrl,
                enabled: true,
                serverName: result.serverName,
                pairingId: result.pairingId,
                // For command polling
                discordUserId: result.discordUserId
                // Link to auth_tokens
              });
              debug.log("setDiscordWebhook response:", setResult);
              showDiscordConnected(result.serverName);
              showDiscordStatus("Connected to Discord!", "success");
              debug.log("Re-syncing character to cloud with Discord user ID");
              try {
                await handleSyncCharacterToCloud();
              } catch (e) {
                debug.warn("Could not re-sync character after Discord link:", e);
              }
            }
          } catch (error) {
            debug.error("Pairing poll error:", error);
          }
        }, 3e3);
        updateCountdown();
      }
      function handleCancelPairing() {
        if (pairingPollInterval) {
          clearInterval(pairingPollInterval);
          pairingPollInterval = null;
        }
        showDiscordNotConnected();
      }
      async function handleDisconnectDiscord() {
        try {
          await browserAPI.runtime.sendMessage({
            action: "setDiscordWebhook",
            webhookUrl: "",
            enabled: false
          });
          showDiscordNotConnected();
          showDiscordStatus("Disconnected from Discord", "success");
        } catch (error) {
          debug.error("Disconnect error:", error);
          showDiscordStatus(`Error: ${error.message}`, "error");
        }
      }
      async function handleTestDiscordWebhook() {
        const testBtn = document.getElementById("testDiscordWebhook");
        try {
          testBtn.disabled = true;
          testBtn.textContent = "Testing...";
          const response = await browserAPI.runtime.sendMessage({
            action: "testDiscordWebhook"
          });
          if (response.success) {
            showDiscordStatus("Test sent! Check Discord.", "success");
          } else {
            showDiscordStatus(`Test failed: ${response.error}`, "error");
          }
        } catch (error) {
          debug.error("Discord test error:", error);
          showDiscordStatus(`Error: ${error.message}`, "error");
        } finally {
          testBtn.disabled = false;
          testBtn.textContent = "Test";
        }
      }
      async function handleSaveDiscordWebhook() {
        const webhookUrl = document.getElementById("discordWebhookUrl").value.trim();
        const saveBtn = document.getElementById("saveDiscordWebhook");
        if (!webhookUrl) {
          showDiscordStatus("Please enter a webhook URL", "error");
          return;
        }
        try {
          saveBtn.disabled = true;
          saveBtn.textContent = "Saving...";
          await browserAPI.runtime.sendMessage({
            action: "setDiscordWebhook",
            webhookUrl,
            enabled: true
          });
          showDiscordConnected("Manual Webhook");
          showDiscordStatus("Webhook saved!", "success");
        } catch (error) {
          debug.error("Save webhook error:", error);
          showDiscordStatus(`Error: ${error.message}`, "error");
        } finally {
          saveBtn.disabled = false;
          saveBtn.textContent = "Save Webhook URL";
        }
      }
      async function handleCheckDiscordIntegration() {
        const checkBtn = document.getElementById("checkDiscordIntegration") || document.getElementById("checkDiscordIntegrationNotConnected");
        if (!checkBtn) {
          debug.error("Check Discord integration button not found");
          showDiscordStatus("Error: Button not found", "error");
          return;
        }
        const originalText = checkBtn.textContent;
        try {
          checkBtn.disabled = true;
          checkBtn.textContent = "Checking...";
          const result = await browserAPI.storage.local.get(["activeCharacterId", "characterProfiles", "diceCloudUserId"]);
          const activeCharacterId = result.activeCharacterId;
          const characterProfiles = result.characterProfiles || {};
          let currentCharacter = null;
          if (activeCharacterId && characterProfiles[activeCharacterId]) {
            currentCharacter = characterProfiles[activeCharacterId];
            debug.log("Found active character in local storage:", currentCharacter.name);
          }
          if (!currentCharacter) {
            debug.log("No local active character, checking Supabase...");
            const supabaseManager = new SupabaseTokenManager();
            const userId = await supabaseManager.getOrCreatePersistentUserId();
            const tokenResult = await supabaseManager.getTokenFromDatabase();
            if (tokenResult.success && tokenResult.tokenData) {
              const discordUserId = tokenResult.tokenData.discord_user_id;
              const dicecloudUserId = tokenResult.tokenData.user_id_dicecloud || result.diceCloudUserId;
              if (discordUserId || dicecloudUserId) {
                let charQuery = discordUserId ? `discord_user_id=eq.${discordUserId}&is_active=eq.true` : `user_id_dicecloud=eq.${dicecloudUserId}&is_active=eq.true`;
                const charResponse = await fetch(
                  `${supabaseManager.supabaseUrl}/rest/v1/rollcloud_characters?${charQuery}&select=*&limit=1`,
                  {
                    headers: {
                      "apikey": supabaseManager.supabaseKey,
                      "Authorization": `Bearer ${supabaseManager.supabaseKey}`
                    }
                  }
                );
                if (charResponse.ok) {
                  const characters = await charResponse.json();
                  if (characters.length > 0) {
                    const dbChar = characters[0];
                    currentCharacter = {
                      name: dbChar.character_name,
                      id: dbChar.dicecloud_character_id,
                      level: dbChar.level,
                      class: dbChar.class,
                      race: dbChar.race
                    };
                    debug.log("Found active character in Supabase:", currentCharacter.name);
                  }
                }
              }
            }
          }
          if (!currentCharacter) {
            showDiscordStatus("No active character found. Set one with /character in Discord or open a character on DiceCloud.", "error");
            return;
          }
          debug.log("Checking Discord integration for character:", currentCharacter.name);
          const response = await browserAPI.runtime.sendMessage({
            action: "checkDiscordCharacterIntegration",
            characterName: currentCharacter.name,
            characterId: currentCharacter.id
          });
          if (response.success) {
            if (response.found) {
              showDiscordStatus(`${currentCharacter.name} is active in Discord server: ${response.serverName}`, "success");
            } else {
              let message = `${currentCharacter.name} is not currently active in any Discord server`;
              if (response.message === "Discord integration not configured") {
                message = `Discord integration not configured. Please set up Discord integration first.`;
              } else if (response.availableCharacter && response.availableCharacter.name !== currentCharacter.name) {
                message = `${currentCharacter.name} is not active. Currently active: ${response.availableCharacter.name} (Level ${response.availableCharacter.level} ${response.availableCharacter.race} ${response.availableCharacter.class})`;
              }
              showDiscordStatus(message, "warning");
            }
          } else {
            showDiscordStatus(`Error checking integration: ${response.error}`, "error");
          }
        } catch (error) {
          debug.error("Check Discord integration error:", error);
          showDiscordStatus(`Error: ${error.message}`, "error");
        } finally {
          if (checkBtn) {
            checkBtn.disabled = false;
            checkBtn.textContent = originalText;
          }
        }
      }
      function showDiscordStatus(message, type) {
        const statusDiv = document.getElementById("discordStatus");
        if (statusDiv) {
          statusDiv.style.display = "block";
          statusDiv.textContent = message;
          statusDiv.style.color = type === "success" ? "#c2185b" : "#e74c3c";
          setTimeout(() => {
            statusDiv.style.display = "none";
          }, 3e3);
        }
      }
      function checkExperimentalBuild() {
        const experimentalIndicators = [
          () => {
            try {
              const manifest = browserAPI.runtime.getManifest();
              return manifest && manifest.name && manifest.name.includes("Experimental");
            } catch (e) {
              debug.log("Could not check manifest name:", e);
              return false;
            }
          },
          () => {
            try {
              const manifest = browserAPI.runtime.getManifest();
              const version = manifest && manifest.version;
              if (!version)
                return false;
              const parts = version.split(".");
              return parts.length === 4 && parts[3] === "1";
            } catch (e) {
              debug.log("Could not check manifest version:", e);
              return false;
            }
          }
        ];
        Promise.all(experimentalIndicators.map(
          (check) => Promise.resolve(check()).catch(() => false)
        )).then((results) => {
          const isExperimental = results.some((result) => result === true);
          if (isExperimental) {
            const experimentalNotice = document.getElementById("experimentalNotice");
            const versionDisplay = document.getElementById("versionDisplay");
            const experimentalInstructions = document.getElementById("experimentalInstructions");
            if (experimentalNotice) {
              experimentalNotice.classList.remove("hidden");
            }
            if (versionDisplay) {
              try {
                const manifest = browserAPI.runtime.getManifest();
                versionDisplay.textContent = `v${manifest.version} - Experimental Sync`;
              } catch (e) {
                versionDisplay.textContent = "Experimental Sync";
              }
            }
            if (experimentalInstructions) {
              experimentalInstructions.classList.remove("hidden");
            }
            debug.log("Experimental build detected");
          } else {
            debug.log("Standard build detected");
          }
        }).catch((error) => {
          debug.log("Error checking experimental build:", error);
          debug.log("Assuming standard build");
        });
      }
    }
  });
})();
//# sourceMappingURL=popup.js.map
