/**
 * CarmaClouds Unified Popup
 * Tab-based interface with lazy loading for VTT adapters
 */

// Detect browser API (Firefox uses 'browser', Chrome uses 'chrome')
const browserAPI = (typeof browser !== 'undefined' && browser.runtime) ? browser : chrome;

// Track loaded adapters
const loadedAdapters = {
  rollcloud: null,
  owlcloud: null,
  foundcloud: null,
  dndbeyond: null
};

// Tabs that don't require a DiceCloud login (they sync via the extension's own
// Supabase session). D&D Beyond pulls a public character through the background.
const NO_LOGIN_TABS = new Set(['dndbeyond']);

// Get saved settings
async function getSettings() {
  const result = await browserAPI.storage.local.get('carmaclouds_settings') || {};
  return result.carmaclouds_settings || {
    lastActiveTab: 'rollcloud',
    enabledVTTs: ['rollcloud', 'owlcloud', 'foundcloud', 'dndbeyond']
  };
}

// Save settings
async function saveSettings(settings) {
  await browserAPI.storage.local.set({ carmaclouds_settings: settings });
}

// Show login required message
function showLoginRequired(contentEl, tabName) {
  const tabNames = {
    rollcloud: 'RollCloud',
    owlcloud: 'OwlCloud',
    foundcloud: 'FoundCloud'
  };

  contentEl.innerHTML = `
    <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px 20px; text-align: center;">
      <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#16a75a" stroke-width="2" style="margin-bottom: 20px;">
        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
      </svg>
      <h2 style="color: #e0e0e0; margin: 0 0 10px 0; font-size: 20px;">DiceCloud Login Required</h2>
      <p style="color: #b0b0b0; margin: 0 0 20px 0; font-size: 14px; line-height: 1.5;">
        ${tabNames[tabName]} needs access to your DiceCloud account to sync characters.<br>
        Click the <strong style="color: #16a75a;">Login</strong> button in the header to get started.
      </p>
      <button
        id="open-auth-from-tab"
        style="background: #16a75a; color: #000; font-weight: 700; border: none; padding: 12px 24px; border-radius: 6px; font-size: 14px; cursor: pointer; transition: background 0.2s ease;"
      >
        🔐 Open Login Modal
      </button>
    </div>
  `;

  // Add event listeners to the button
  const btn = contentEl.querySelector('#open-auth-from-tab');
  if (btn) {
    btn.addEventListener('click', openAuthModal);
    btn.addEventListener('mouseover', () => {
      btn.style.background = '#1bc76b';
    });
    btn.addEventListener('mouseout', () => {
      btn.style.background = '#16a75a';
    });
  }
}

// Switch to a tab
async function switchTab(tabName) {
  console.log(`Switching to ${tabName} tab`);

  // Update tab buttons
  document.querySelectorAll('.tab-button').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });

  // Update tab panes
  document.querySelectorAll('.tab-pane').forEach(pane => {
    pane.classList.toggle('active', pane.id === `${tabName}-content`);
  });

  const contentEl = document.getElementById(`${tabName}-content`);

  // Check if user is authenticated (D&D Beyond syncs without a DiceCloud login)
  const token = await getAuthToken();
  if (!token && !NO_LOGIN_TABS.has(tabName)) {
    // Show login required message
    showLoginRequired(contentEl, tabName);
    // Clear the loaded adapter so it can be reloaded after login
    loadedAdapters[tabName] = null;
  } else {
    // Lazy load adapter if not already loaded
    if (!loadedAdapters[tabName]) {
      console.log(`Loading ${tabName} adapter for the first time...`);
      try {
        const module = await import(`./adapters/${tabName}/adapter.js`);
        loadedAdapters[tabName] = module;

        // Initialize the adapter
        if (module.init && typeof module.init === 'function') {
          await module.init(contentEl);
        }
      } catch (error) {
        console.error(`Failed to load ${tabName} adapter:`, error);
        contentEl.innerHTML = `
          <div class="error">
            <strong>Failed to load ${tabName}</strong>
            <p>${error.message}</p>
          </div>
        `;
      }
    }
  }

  // Save last active tab
  const settings = await getSettings();
  settings.lastActiveTab = tabName;
  await saveSettings(settings);
}

// Settings modal functions
function openSettingsModal() {
  const modal = document.getElementById('settings-modal');
  modal.classList.add('active');
}

function closeSettingsModal() {
  const modal = document.getElementById('settings-modal');
  modal.classList.remove('active');
}

// Clear local character data
async function handleClearLocalData() {
  const confirmed = confirm(
    '⚠️ Clear Local Data?\n\n' +
    'This will delete all character data stored locally in this browser.\n' +
    'Cloud data will NOT be affected.\n\n' +
    'Are you sure you want to continue?'
  );
  
  if (!confirmed) return;
  
  try {
    // Clear local storage
    await browserAPI.storage.local.remove(['carmaclouds_characters', 'characterProfiles', 'activeCharacterId']);
    
    alert('✅ Local data cleared successfully!\n\nThe popup will now reload.');
    
    // Reload the popup to show empty state
    window.location.reload();
  } catch (error) {
    console.error('Error clearing local data:', error);
    alert('❌ Failed to clear local data: ' + error.message);
  }
}

// Reset UI positions to default
async function handleResetPositions() {
  const confirmed = confirm(
    '🔄 Reset UI Positions?\n\n' +
    'This will reset the positions of:\n' +
    '• DiceCloud sync button\n' +
    '• Roll20 character sheet button\n' +
    '• Roll20 status bar\n' +
    '• Character sheet overlay\n' +
    '• GM mode popup\n\n' +
    'All UI elements will return to their default positions.\n\n' +
    'Are you sure you want to continue?'
  );

  if (!confirmed) return;

  try {
    // Send message to all tabs to reset their positions
    const tabs = await browserAPI.tabs.query({});

    for (const tab of tabs) {
      try {
        await browserAPI.tabs.sendMessage(tab.id, {
          action: 'resetUIPositions'
        });
      } catch (error) {
        // Tab might not have content script injected, that's okay
        console.log('Could not send reset message to tab:', tab.id);
      }
    }

    alert('✅ UI positions reset successfully!\n\nPlease reload any open Roll20 or DiceCloud pages to see the changes.');
  } catch (error) {
    console.error('Error resetting positions:', error);
    alert('❌ Failed to reset positions: ' + error.message);
  }
}

// Clear cloud character data
async function handleClearCloudData() {
  const confirmed = confirm(
    '⚠️ Clear Cloud Data?\n\n' +
    'This will delete ALL character data from the cloud (Supabase).\n' +
    'Local data will NOT be affected.\n\n' +
    'This action CANNOT be undone!\n\n' +
    'Are you sure you want to continue?'
  );

  if (!confirmed) return;

  const doubleConfirm = confirm(
    '🚨 FINAL WARNING 🚨\n\n' +
    'You are about to permanently delete all cloud character data.\n\n' +
    'Type your confirmation by clicking OK.'
  );

  if (!doubleConfirm) return;

  try {
    // Send message to background to clear cloud data
    const response = await browserAPI.runtime.sendMessage({
      action: 'clearAllCloudData'
    });

    if (response && response.success) {
      alert('✅ Cloud data cleared successfully!\n\n' + (response.message || ''));
    } else {
      throw new Error(response?.error || 'Unknown error');
    }
  } catch (error) {
    console.error('Error clearing cloud data:', error);
    alert('❌ Failed to clear cloud data: ' + error.message);
  }
}

// DiceCloud Auth modal functions
function openAuthModal() {
  const modal = document.getElementById('dicecloud-auth-modal');
  modal.classList.add('active');
  updateAuthView();
}

function closeAuthModal() {
  const modal = document.getElementById('dicecloud-auth-modal');
  modal.classList.remove('active');
}

// Get auth token from storage
async function getAuthToken() {
  // Check both storage keys for compatibility
  const result = await browserAPI.storage.local.get(['dicecloud_auth_token', 'diceCloudToken']);
  return result?.dicecloud_auth_token || result?.diceCloudToken || null;
}

// Save auth token to storage
async function saveAuthToken(token, userId = null, username = null) {
  console.log('💾 Saving auth token with userId:', userId || 'not provided', 'username:', username || 'not provided');

  // Store token, user ID, and username
  const storageData = { dicecloud_auth_token: token };
  if (userId) {
    storageData.diceCloudUserId = userId;
  }
  if (username) {
    storageData.username = username;
  }

  await browserAPI.storage.local.set(storageData);
  await updateAuthStatus();
  await updateAuthView();

  // Also sync to database if SupabaseTokenManager is available
  try {
    if (typeof SupabaseTokenManager !== 'undefined') {
      const supabaseManager = new SupabaseTokenManager();

      // Get user info for the token
      const result = await browserAPI.storage.local.get(['username', 'diceCloudUserId']);

      console.log('📤 Syncing to database with data:', {
        hasToken: !!token,
        userId: userId || result.diceCloudUserId || 'none',
        username: username || result.username || 'none'
      });

      // Store token in database
      const dbResult = await supabaseManager.storeToken({
        token: token,
        userId: userId || result.diceCloudUserId,
        tokenExpires: new Date(Date.now() + (24 * 60 * 60 * 1000)).toISOString(), // 24 hours from now
        username: username || result.username || 'DiceCloud User'
      });

      if (dbResult.success) {
        console.log('✅ Auth token synced to database');
      } else {
        console.log('⚠️ Failed to sync auth token to database:', dbResult.error);
      }
    }
  } catch (dbError) {
    console.log('⚠️ Database sync not available:', dbError);
    // Don't show error to user as this is non-critical
  }

  // Reload current tab to show adapter content
  await reloadCurrentTab();
}

// Clear auth token
async function clearAuthToken() {
  await browserAPI.storage.local.remove('dicecloud_auth_token');
  updateAuthStatus();
  updateAuthView();
  // Reload current tab to show login message
  await reloadCurrentTab();
}

// Reload the currently active tab
async function reloadCurrentTab() {
  const activeTab = document.querySelector('.tab-button.active');
  if (activeTab) {
    const tabName = activeTab.dataset.tab;
    // Clear the loaded adapter
    loadedAdapters[tabName] = null;
    // Reload the tab
    await switchTab(tabName);
  }
}

// Update auth status in header button
async function updateAuthStatus() {
  const token = await getAuthToken();
  const statusText = document.getElementById('auth-status-text');

  if (token) {
    statusText.textContent = 'Logged In';
    statusText.style.color = '#000000'; // Black text on green background
  } else {
    statusText.textContent = 'Login';
    statusText.style.color = 'white';
  }
}

// Update auth view in modal
async function updateAuthView() {
  const token = await getAuthToken();
  const loginView = document.getElementById('auth-login-view');
  const loggedInView = document.getElementById('auth-logged-in-view');

  if (token) {
    loginView.classList.add('hidden');
    loggedInView.classList.remove('hidden');
  } else {
    loginView.classList.remove('hidden');
    loggedInView.classList.add('hidden');
  }
}

// Auto-connect to DiceCloud
async function autoConnect() {
  const btn = document.getElementById('autoConnectBtn');
  const errorDiv = document.getElementById('loginError');

  try {
    btn.disabled = true;
    btn.textContent = '⏳ Checking...';
    errorDiv.classList.add('hidden');

    // Check if user has a DiceCloud tab open
    const tabs = await browserAPI.tabs.query({ url: '*://*.dicecloud.com/*' });

    if (!tabs || tabs.length === 0) {
      // No DiceCloud tab found
      errorDiv.innerHTML = '<div style="background: #0d4a30; color: #16a75a; padding: 12px; border-radius: 6px; border: 1px solid #16a75a;"><strong>Navigate to DiceCloud First</strong><br>Open <a href="https://dicecloud.com" target="_blank" style="color: #1bc76b; text-decoration: underline;">dicecloud.com</a> in a tab, log in, then click this button to connect.</div>';
      errorDiv.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = '🔐 Connect with DiceCloud';
      return;
    }

    // First, try to get auth data from content script via message (more reliable in Chrome 144+)
    console.log('🔍 Requesting auth data from DiceCloud content script...');
    console.log('📍 Tab URL:', tabs[0].url);
    console.log('📍 Tab ID:', tabs[0].id);
    let authData = null;
    
    try {
      // Wait a moment for content script to be ready
      await new Promise(resolve => setTimeout(resolve, 100));

      // Race the message against a timeout. Some browsers (notably Firefox when
      // a listener mishandles the async-response contract) can leave this promise
      // pending forever, which would hang the button on "Checking..." with no
      // error. If it times out we reject and fall through to the injection/cookie
      // fallback below instead of spinning indefinitely.
      authData = await Promise.race([
        browserAPI.tabs.sendMessage(tabs[0].id, { action: 'getAuthData' }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('getAuthData timed out')), 3000))
      ]);
      console.log('✅ Auth data received from content script:', authData);
    } catch (messageError) {
      console.warn('⚠️ Could not get auth data from content script:', messageError);
      console.warn('⚠️ Error details:', messageError.message, messageError.stack);
      console.log('🔄 Trying script injection fallback...');
      
      // Fallback: Try to inject a script to get auth data from the page
      try {
        console.log('[DIAGNOSTIC] Attempting script injection into tab:', tabs[0].id, 'URL:', tabs[0].url);
        let results;
        
        if (typeof chrome !== 'undefined' && browserAPI.scripting) {
          console.log('[DIAGNOSTIC] Using Chrome scripting API');
          results = await browserAPI.scripting.executeScript({
            target: { tabId: tabs[0].id },
            func: () => {
              console.log('[DIAGNOSTIC] Injected script running on page');
              
              // Directly read Meteor auth tokens (Chrome 144 compatible)
              let meteorUserId = null;
              let meteorLoginToken = null;
              
              try {
                meteorUserId = localStorage.getItem('Meteor.userId');
                meteorLoginToken = localStorage.getItem('Meteor.loginToken');
                console.log('[DIAGNOSTIC] localStorage accessible:', { hasUserId: !!meteorUserId, hasToken: !!meteorLoginToken });
              } catch (e) {
                console.log('[DIAGNOSTIC] localStorage access error:', e.message);
              }
              
              const authData = {
                localStorage: {},
                sessionStorage: {},
                meteor: null,
                authToken: null,
                _diagnostic: {
                  localStorageAccessible: true,
                  localStorageError: null,
                  windowMeteorExists: typeof window.Meteor !== 'undefined',
                  localStorageKeyCount: 0
                }
              };

              // Count localStorage keys for diagnostic
              try {
                authData._diagnostic.localStorageKeyCount = localStorage.length;
                // Try to get a sample key to verify access
                if (localStorage.length > 0) {
                  authData._diagnostic.sampleKey = localStorage.key(0);
                }
              } catch (e) {
                authData._diagnostic.localStorageAccessible = false;
                authData._diagnostic.localStorageError = e.message;
              }

              if (meteorUserId || meteorLoginToken) {
                authData.meteor = {
                  userId: meteorUserId,
                  loginToken: meteorLoginToken
                };

                // Try to get username from Meteor.user() if available
                if (window.Meteor && window.Meteor.user) {
                  try {
                    const user = window.Meteor.user();
                    if (user) {
                      authData.meteor.username = user.username ||
                                                 user.emails?.[0]?.address ||
                                                 user.profile?.username ||
                                                 user.profile?.name ||
                                                 null;
                    }
                  } catch (e) {
                    // Meteor.user() might not be available, that's okay
                  }
                }
              }
              
              // Check for any global auth variables
              if (window.authToken) authData.authToken = window.authToken;
              if (window.token) authData.authToken = window.token;
              
              return authData;
            }
          });
          console.log('[DIAGNOSTIC] Script injection completed, results:', results);
        } else if (typeof browser !== 'undefined' && browser.tabs) {
          // Firefox (Manifest V2) - use browser.tabs.executeScript
          console.log('[DIAGNOSTIC] Using Firefox executeScript API');
          results = await browser.tabs.executeScript(tabs[0].id, {
            code: `
              (() => {
                // Directly read Meteor auth tokens
                const meteorUserId = localStorage.getItem('Meteor.userId');
                const meteorLoginToken = localStorage.getItem('Meteor.loginToken');
                
                const authData = {
                  localStorage: {},
                  sessionStorage: {},
                  meteor: null,
                  authToken: null,
                  _diagnostic: {
                    localStorageAccessible: true,
                    localStorageKeyCount: localStorage.length
                  }
                };

                if (meteorUserId || meteorLoginToken) {
                  authData.meteor = {
                    userId: meteorUserId,
                    loginToken: meteorLoginToken
                  };
                }
                
                return authData;
              })();
            `
          });
        } else {
          throw new Error('No scripting API available');
        }

        // Firefox returns results directly in array, Chrome wraps in .result property
        authData = (typeof chrome !== 'undefined' && browserAPI.scripting)
          ? results[0]?.result
          : results[0];
        console.log('Auth data from script injection:', authData);
      } catch (scriptError) {
        console.warn('❌ Script injection also failed:', scriptError);
      }
    }

      // Try to extract a token and user info from the collected data
      let token = null;
      let userId = null;
      let username = null;

      if (authData?.meteor?.loginToken) {
        token = authData.meteor.loginToken;
        userId = authData.meteor.userId;
        username = authData.meteor.username;
      } else if (authData?.authToken) {
        token = authData.authToken;
      } else {
        // Check localStorage for tokens
        for (const [key, value] of Object.entries(authData?.localStorage || {})) {
          if (value && value.length > 10) { // Assume tokens are longer than 10 chars
            token = value;
            break;
          }
        }
      }

      console.log('🔑 Extracted from DiceCloud:', {
        hasToken: !!token,
        userId: userId || 'not found',
        username: username || 'not found',
        authData: authData ? {
          hasMeteor: !!authData.meteor,
          hasAuthToken: !!authData.authToken,
          diagnostic: authData._diagnostic
        } : 'null'
      });

      if (token) {
        await saveAuthToken(token, userId, username);
        errorDiv.classList.add('hidden');
        closeAuthModal();
        return;
      }

    // Fallback to cookie method if script injection fails
    const cookies = await browserAPI.cookies.getAll({ domain: '.dicecloud.com' });
    console.log('Available DiceCloud cookies:', cookies.map(c => ({ name: c.name, domain: c.domain, value: c.value ? '***' : 'empty' })));
    
    const authCookie = cookies.find(c =>
      c.name === 'dicecloud_auth' ||
      c.name === 'meteor_login_token' ||
      c.name === 'authToken' ||
      c.name === 'loginToken' ||
      c.name === 'userId' ||
      c.name === 'token' ||
      c.name === 'x_mtok' ||  // Meteor token cookie used by DiceCloud
      c.name.includes('auth') ||
      c.name.includes('token')
    );

    if (authCookie && authCookie.value) {
      await saveAuthToken(authCookie.value);
      errorDiv.classList.add('hidden');
      closeAuthModal();
    } else {
      const cookieNames = cookies.map(c => c.name).join(', ');
      const cookieCount = cookies.length;
      
      // Build diagnostic info
      let diagnosticInfo = '';
      if (authData && authData._diagnostic) {
        diagnosticInfo = `
          <br><br><small style="color: #888;">
          Diagnostics:<br>
          - localStorage accessible: ${authData._diagnostic.localStorageAccessible}<br>
          - localStorage keys found: ${authData._diagnostic.localStorageKeyCount}<br>
          - window.Meteor exists: ${authData._diagnostic.windowMeteorExists}<br>
          - localStorage error: ${authData._diagnostic.localStorageError || 'none'}
          </small>
        `;
      }
      
      errorDiv.innerHTML = `<div style="color: #ff6b6b;">
        <strong>No login detected.</strong><br>
        Found ${cookieCount} cookies: ${cookieNames || 'none'}.<br>
        Make sure you're logged in to DiceCloud in your open tab.<br><br>
        <button onclick="document.getElementById('manualTokenSection').style.display='block'" style="background: #4a9eff; color: white; border: none; padding: 8px 16px; border-radius: 4px; cursor: pointer;">
          Enter Token Manually
        </button>
        <div id="manualTokenSection" style="display: none; margin-top: 10px;">
          <input type="text" id="manualTokenInput" placeholder="Paste your Meteor.loginToken here" style="width: 100%; padding: 8px; margin-bottom: 8px; background: #2a2a2a; color: white; border: 1px solid #444; border-radius: 4px;">
          <button onclick="window.saveManualToken()" style="background: #16a75a; color: white; border: none; padding: 8px 16px; border-radius: 4px; cursor: pointer;">Save Token</button>
        </div>
        ${diagnosticInfo}
      </div>`;
      
      // Add global function for manual token save
      window.saveManualToken = async () => {
        const manualToken = document.getElementById('manualTokenInput').value.trim();
        if (manualToken) {
          await saveAuthToken(manualToken);
          errorDiv.classList.add('hidden');
          closeAuthModal();
        }
      };
      
      errorDiv.classList.remove('hidden');
      btn.disabled = false;
      btn.textContent = '🔐 Connect with DiceCloud';
    }

  } catch (error) {
    console.error('Auto-connect error:', error);
    errorDiv.innerHTML = `<div style="color: #ff6b6b;">Error: ${error.message}</div>`;
    errorDiv.classList.remove('hidden');
    btn.disabled = false;
    btn.textContent = '🔐 Connect with DiceCloud';
  }
}

// Manual login to DiceCloud
async function manualLogin(username, password) {
  const btn = document.getElementById('usernameLoginBtn');
  const errorDiv = document.getElementById('loginError');

  try {
    btn.disabled = true;
    btn.textContent = '⏳ Logging in...';
    errorDiv.classList.add('hidden');

    // Try multiple possible DiceCloud API endpoints
    const endpoints = [
      'https://dicecloud.com/api/login',
      'https://v2.dicecloud.com/api/login',
      'https://app.dicecloud.com/api/login',
      'https://dicecloud.com/login',
      'https://v2.dicecloud.com/login'
    ];

    let lastError = null;
    let success = false;

    for (const endpoint of endpoints) {
      try {
        console.log(`Trying login endpoint: ${endpoint}`);
        
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
          mode: 'cors',
          credentials: 'omit'
        });

        console.log(`Response status: ${response.status}`);

        if (response.ok) {
          const data = await response.json();
          console.log(`Success with ${endpoint}:`, data);
          
          if (data.token || data.authToken || data.loginToken) {
            const token = data.token || data.authToken || data.loginToken;
            await saveAuthToken(token);
            errorDiv.classList.add('hidden');
            closeAuthModal();
            success = true;
            break;
          }
        } else {
          console.warn(`Failed with ${endpoint}: ${response.status} ${response.statusText}`);
        }
      } catch (endpointError) {
        console.warn(`Failed with ${endpoint}:`, endpointError.message);
        lastError = endpointError;
      }
    }

    if (!success) {
      throw new Error(`Login failed. Tried ${endpoints.length} endpoints. Last error: ${lastError?.message || 'Unknown error'}`);
    }

  } catch (error) {
    console.error('Manual login error:', error);
    errorDiv.innerHTML = `<div style="color: #ff6b6b;">${error.message}</div>`;
    errorDiv.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = '🔐 Login to DiceCloud';
  }
}

// Logout
async function logout() {
  await clearAuthToken();
  closeAuthModal();
}

/**
 * Check and update auth token if available
 * This function validates the current auth token and updates the auth_tokens table if necessary
 */
async function checkAndUpdateAuthToken() {
  try {
    // Check if SupabaseTokenManager is available
    if (typeof SupabaseTokenManager === 'undefined') {
      console.log('⚠️ SupabaseTokenManager not available, skipping auth token check');
      return;
    }

    const supabaseManager = new SupabaseTokenManager();

    // Get current token from storage (check both old and new key names)
    const result = await browserAPI.storage.local.get(['diceCloudToken', 'dicecloud_auth_token', 'username', 'tokenExpires', 'diceCloudUserId', 'authId']);

    console.log('🔍 Storage contents:', {
      diceCloudToken: result.diceCloudToken ? '***found***' : 'NOT FOUND',
      dicecloud_auth_token: result.dicecloud_auth_token ? '***found***' : 'NOT FOUND',
      username: result.username,
      diceCloudUserId: result.diceCloudUserId
    });

    const token = result.diceCloudToken || result.dicecloud_auth_token;

    if (!token) {
      console.log('⚠️ No auth token found, skipping auth token check');
      return;
    }

    console.log('🔍 Checking auth token validity...');
    console.log('🔑 Using token:', token ? '***found***' : 'NOT FOUND');

    // Always try to sync the current token to database to ensure it's up to date
    try {
      const syncResult = await supabaseManager.storeToken({
        token: token,
        userId: result.diceCloudUserId || result.username,
        tokenExpires: result.tokenExpires || new Date(Date.now() + (24 * 60 * 60 * 1000)).toISOString(),
        username: result.username || 'DiceCloud User'
      });
      
      if (syncResult.success) {
        console.log('✅ Auth token synced to database');
      } else {
        console.log('⚠️ Failed to sync auth token to database:', syncResult.error);
      }
    } catch (syncError) {
      console.log('⚠️ Database sync failed:', syncError);
    }
    
    // Check session validity
    const sessionCheck = await supabaseManager.checkSessionValidity();
    
    if (!sessionCheck.valid) {
      console.log('⚠️ Auth token session is invalid, attempting to refresh...');
      
      // Try to refresh the token
      const refreshResult = await supabaseManager.refreshToken();
      
      if (refreshResult.success) {
        console.log('✅ Auth token refreshed successfully');
        
        // Update local storage with new token
        await browserAPI.storage.local.set({
          diceCloudToken: refreshResult.token,
          tokenExpires: refreshResult.expires,
          diceCloudUserId: refreshResult.userId
        });
        
        // Sync the refreshed token to database
        try {
          await supabaseManager.storeToken({
            token: refreshResult.token,
            userId: refreshResult.userId,
            expires: refreshResult.expires,
            lastChecked: new Date().toISOString()
          });
          console.log('✅ Refreshed token synced to database');
        } catch (refreshSyncError) {
          console.log('⚠️ Failed to sync refreshed token:', refreshSyncError);
        }
        
        // Update auth status display
        await updateAuthStatus();
        
        showNotification('✅ Authentication refreshed', 'success');
      } else {
        console.log('❌ Failed to refresh auth token');
        showNotification('❌ Authentication expired. Please log in again.', 'error');
      }
    } else {
      console.log('✅ Auth token is valid and synced');
    }
  } catch (error) {
    console.error('❌ Error checking auth token:', error);
    // Don't show error to user as this is non-critical functionality
  }
}

// Update Supabase auth UI based on user state
function updateSupabaseAuthUI(user) {
  console.log('🔄 Updating Supabase auth UI, user:', user);
  const loginView = document.getElementById('supabase-login-view');
  const loggedInView = document.getElementById('supabase-logged-in-view');
  const emailDisplay = document.getElementById('supabase-user-email');

  if (user) {
    // User is signed in
    console.log('✅ User signed in, showing logged in view');
    loginView.classList.add('hidden');
    loggedInView.classList.remove('hidden');
    if (emailDisplay) {
      emailDisplay.textContent = user.email;
    }
  } else {
    // User is not signed in
    console.log('❌ No user, showing login view');
    loginView.classList.remove('hidden');
    loggedInView.classList.add('hidden');
  }
}

// Initialize popup
async function init() {
  console.log('Initializing CarmaClouds popup...');

  // Populate version from manifest
  const manifest = browserAPI.runtime.getManifest();
  const versionElement = document.querySelector('.info-value');
  if (versionElement && manifest.version) {
    versionElement.textContent = manifest.version;
  }

  // Get settings
  const settings = await getSettings();
  // The saved tab may no longer exist (e.g. the archived CoyoteCloud tab).
  const lastTab = settings.lastActiveTab in loadedAdapters ? settings.lastActiveTab : 'rollcloud';

  // Set up tab click handlers
  document.querySelectorAll('.tab-button').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabName = btn.dataset.tab;
      if (tabName) {
        switchTab(tabName);
      } else {
        console.warn('Tab button missing data-tab attribute:', btn);
      }
    });
  });

  // Set up settings button
  document.getElementById('settings-button').addEventListener('click', openSettingsModal);
  document.getElementById('close-settings').addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeSettingsModal();
  });

  // Set up data management buttons
  document.getElementById('clear-local-data-btn').addEventListener('click', handleClearLocalData);
  document.getElementById('clear-cloud-data-btn').addEventListener('click', handleClearCloudData);
  document.getElementById('reset-positions-btn').addEventListener('click', handleResetPositions);

  // Set up refresh button
  document.getElementById('refresh-button').addEventListener('click', async () => {
    // Get current active tab
    const activeTab = document.querySelector('.tab-button.active')?.dataset.tab;
    if (activeTab) {
      // Check and update auth token if available
      await checkAndUpdateAuthToken();
      
      // Clear the loaded adapter
      loadedAdapters[activeTab] = null;
      // Reload the current tab
      await switchTab(activeTab);
    }
  });

  // Close modal when clicking outside
  document.getElementById('settings-modal').addEventListener('click', (e) => {
    if (e.target.id === 'settings-modal') {
      closeSettingsModal();
    }
  });

  // Set up auth button and modal
  document.getElementById('dicecloud-auth-button').addEventListener('click', openAuthModal);
  document.getElementById('close-dicecloud-auth').addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeAuthModal();
  });

  // Close auth modal when clicking outside
  document.getElementById('dicecloud-auth-modal').addEventListener('click', (e) => {
    if (e.target.id === 'dicecloud-auth-modal') {
      closeAuthModal();
    }
  });

  // Auto-connect button
  document.getElementById('autoConnectBtn').addEventListener('click', autoConnect);

  // Manual login form
  document.getElementById('usernameLoginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    manualLogin(username, password);
  });

  // Logout button
  document.getElementById('logoutBtn').addEventListener('click', logout);

  // Set up auth modal tab switching
  document.querySelectorAll('[data-auth-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabName = btn.dataset.authTab;

      // Update tab buttons
      document.querySelectorAll('[data-auth-tab]').forEach(b => {
        b.classList.toggle('active', b.dataset.authTab === tabName);
      });

      // Update tab panes
      document.querySelectorAll('.auth-tab-pane').forEach(pane => {
        pane.style.display = pane.id === `${tabName}-auth-content` ? 'block' : 'none';
      });
    });
  });

  // Password toggle functionality
  const passwordToggle = document.getElementById('supabase-password-toggle');
  const passwordField = document.getElementById('supabase-password');

  if (passwordToggle && passwordField) {
    const eyeIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
    const eyeSlashIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>';

    passwordToggle.addEventListener('click', () => {
      if (passwordField.type === 'password') {
        passwordField.type = 'text';
        passwordToggle.innerHTML = eyeSlashIcon;
        passwordToggle.setAttribute('aria-label', 'Hide password');
      } else {
        passwordField.type = 'password';
        passwordToggle.innerHTML = eyeIcon;
        passwordToggle.setAttribute('aria-label', 'Show password');
      }
    });
  }

  // Supabase auth error formatting
  function formatAuthError(error) {
    const message = error?.message || '';

    if (message.includes('Invalid login credentials')) {
      return 'Incorrect email or password. Please try again.';
    }
    if (message.includes('Email not confirmed')) {
      return 'Please check your email and click the confirmation link before signing in.';
    }
    if (message.includes('User already registered')) {
      return 'An account with this email already exists. Try signing in instead.';
    }
    if (message.includes('Password should be at least 6 characters')) {
      return 'Password must be at least 6 characters long.';
    }
    if (message.includes('invalid format') || message.includes('Unable to validate email')) {
      return 'Please enter a valid email address.';
    }
    if (message.includes('rate limit') || message.includes('Email rate limit exceeded')) {
      return 'Too many attempts. Please wait a few minutes and try again.';
    }
    if (message.includes('Signup requires email')) {
      return 'Please enter your email address.';
    }
    if (message.includes('network') || message.includes('fetch')) {
      return 'Network error. Please check your connection and try again.';
    }

    return 'Authentication failed. Please try again.';
  }

  // Show success message that fades out after 2 seconds
  function showSuccessMessage(message) {
    const successDiv = document.getElementById('supabase-auth-success');
    const errorDiv = document.getElementById('supabase-auth-error');

    if (!successDiv) return;

    // Hide error message
    errorDiv.classList.add('hidden');

    // Show success message
    successDiv.textContent = message;
    successDiv.classList.remove('hidden');
    successDiv.style.opacity = '1';

    // Fade out after 2 seconds
    setTimeout(() => {
      successDiv.style.opacity = '0';
      setTimeout(() => {
        successDiv.classList.add('hidden');
      }, 300); // Wait for fade animation to complete
    }, 2000);
  }

  // Supabase auth handlers
  const supabase = window.supabaseClient;
  if (supabase) {
    // Check current Supabase auth state
    const { data: { session } } = await supabase.auth.getSession();
    updateSupabaseAuthUI(session?.user);

    // Listen for auth state changes
    supabase.auth.onAuthStateChange((event, session) => {
      updateSupabaseAuthUI(session?.user);
    });

    // Sign in form
    document.getElementById('supabase-auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('supabase-email').value.trim();
      const password = document.getElementById('supabase-password').value;
      const errorDiv = document.getElementById('supabase-auth-error');
      const signInBtn = document.getElementById('supabase-signin-btn');

      // Disable button and show loading state
      if (signInBtn) {
        signInBtn.disabled = true;
        signInBtn.textContent = 'Signing in...';
      }

      try {
        console.log('🔐 Attempting sign in...');
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        console.log('🔐 Sign in response:', { data, error });
        if (error) throw error;
        errorDiv.classList.add('hidden');
        // Forward the account session to the service worker (the auth authority)
        // so every context (SW, adapters, FoundCloud) shares this identity.
        try {
          await browserAPI.runtime.sendMessage({
            type: 'CC_AUTH_SET',
            access_token: data?.session?.access_token,
            refresh_token: data?.session?.refresh_token,
          });
        } catch (e) { console.warn('CC_AUTH_SET failed:', e); }
        console.log('✅ Sign in successful, showing success message');
        showSuccessMessage('✅ Signed in successfully!');
      } catch (error) {
        console.error('❌ Sign in error:', error);
        errorDiv.textContent = formatAuthError(error);
        errorDiv.classList.remove('hidden');
      } finally {
        // Re-enable button
        if (signInBtn) {
          signInBtn.disabled = false;
          signInBtn.textContent = 'Sign In';
        }
      }
    });

    // Sign up button
    document.getElementById('supabase-signup-btn').addEventListener('click', async () => {
      console.log('🔐 Sign up button clicked');
      const email = document.getElementById('supabase-email').value.trim();
      const password = document.getElementById('supabase-password').value;
      const errorDiv = document.getElementById('supabase-auth-error');
      const signUpBtn = document.getElementById('supabase-signup-btn');
      console.log(`📧 Email: ${email}, Password length: ${password?.length}`);

      if (!email || !password) {
        console.log('❌ Missing email or password');
        errorDiv.textContent = 'Please enter email and password';
        errorDiv.classList.remove('hidden');
        return;
      }

      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        console.log('❌ Invalid email format');
        errorDiv.textContent = 'Please enter a valid email address';
        errorDiv.classList.remove('hidden');
        return;
      }

      if (password.length < 6) {
        console.log('❌ Password too short');
        errorDiv.textContent = 'Password must be at least 6 characters long';
        errorDiv.classList.remove('hidden');
        return;
      }

      // Disable button and show loading state
      if (signUpBtn) {
        signUpBtn.disabled = true;
        signUpBtn.textContent = 'Creating account...';
      }

      try {
        console.log('🔐 Attempting sign up...');
        const { data, error } = await supabase.auth.signUp({ email, password });
        console.log('🔐 Sign up response:', { data, error });
        if (error) throw error;
        errorDiv.classList.add('hidden');
        // If sign-up returned a session (no email confirmation required), share it
        // with the service worker so all contexts use this identity.
        if (data?.session?.access_token) {
          try {
            await browserAPI.runtime.sendMessage({
              type: 'CC_AUTH_SET',
              access_token: data.session.access_token,
              refresh_token: data.session.refresh_token,
            });
          } catch (e) { console.warn('CC_AUTH_SET failed:', e); }
        }
        console.log('✅ Sign up successful, user:', data?.user);
        showSuccessMessage('✅ Account created successfully!');
      } catch (error) {
        console.error('❌ Sign up error:', error);
        errorDiv.textContent = formatAuthError(error);
        errorDiv.classList.remove('hidden');
      } finally {
        // Re-enable button
        if (signUpBtn) {
          signUpBtn.disabled = false;
          signUpBtn.textContent = 'Sign Up';
        }
      }
    });

    // Sign out button
    document.getElementById('supabase-signout-btn').addEventListener('click', async () => {
      try {
        await supabase.auth.signOut();
        // Tell the service worker to drop the account session too (it will fall
        // back to an anonymous session on the next sync).
        try { await browserAPI.runtime.sendMessage({ type: 'CC_AUTH_SET' }); } catch (_) {}
      } catch (error) {
        console.error('Error signing out:', error);
      }
    });

    // GDPR right-to-erasure: delete every character + token owned by this account.
    const deleteDataBtn = document.getElementById('supabase-delete-data-btn');
    if (deleteDataBtn) {
      deleteDataBtn.addEventListener('click', async () => {
        if (!confirm('Permanently delete ALL your synced characters and your stored token?\n\nThis cannot be undone.')) {
          return;
        }
        deleteDataBtn.disabled = true;
        const original = deleteDataBtn.textContent;
        deleteDataBtn.textContent = '⏳ Deleting…';
        try {
          const { error } = await supabase.rpc('delete_my_account_data');
          if (error) throw error;
          // Sign out locally + in the SW now that the data is gone.
          try { await supabase.auth.signOut(); } catch (_) {}
          try { await browserAPI.runtime.sendMessage({ type: 'CC_AUTH_SET' }); } catch (_) {}
          showSuccessMessage('✅ All your data has been deleted.');
        } catch (error) {
          console.error('Delete data failed:', error);
          alert('Failed to delete data: ' + (error.message || error));
          deleteDataBtn.disabled = false;
          deleteDataBtn.textContent = original;
        }
      });
    }
  }

  // Check and update auth status
  await updateAuthStatus();

  // Set up external links
  document.getElementById('open-website').addEventListener('click', (e) => {
    e.preventDefault();
    browserAPI.tabs.create({ url: 'https://carmaclouds.vercel.app' });
  });

  document.getElementById('open-github').addEventListener('click', (e) => {
    e.preventDefault();
    browserAPI.tabs.create({ url: 'https://github.com/CarmaNayeli/carmaclouds' });
  });

  document.getElementById('open-issues').addEventListener('click', (e) => {
    e.preventDefault();
    browserAPI.tabs.create({ url: 'https://github.com/CarmaNayeli/carmaclouds/issues' });
  });

  document.getElementById('open-sponsor').addEventListener('click', (e) => {
    e.preventDefault();
    browserAPI.tabs.create({ url: 'https://github.com/sponsors/CarmaNayeli/' });
  });

  // Set up sync to CarmaClouds button
  const syncBtn = document.getElementById('syncToCarmaCloudsBtn');
  if (syncBtn) {
    syncBtn.addEventListener('click', handleSyncToCarmaClouds);
  }

  // Load the last active tab
  await switchTab(lastTab);
}

// Handle sync to CarmaClouds button click
async function handleSyncToCarmaClouds() {
  const btn = document.getElementById('syncToCarmaCloudsBtn');
  const statusDiv = document.getElementById('syncStatus');

  if (!btn || !statusDiv) return;

  const originalText = btn.innerHTML;

  try {
    btn.disabled = true;
    btn.innerHTML = '⏳ Syncing...';
    statusDiv.textContent = 'Fetching character data from DiceCloud...';
    statusDiv.style.color = '#b0b0b0';

    // Get character data from background script
    const response = await browserAPI.runtime.sendMessage({ action: 'getCharacterData' });

    if (!response || !response.success || !response.data) {
      throw new Error('No character data available. Please sync from DiceCloud first.');
    }

    const characterData = response.data;
    console.log('📦 Character data received:', characterData);

    // Store in local storage first
    statusDiv.textContent = 'Storing character locally...';

    const existingData = await browserAPI.storage.local.get('carmaclouds_characters');
    const characters = existingData.carmaclouds_characters || [];

    // Update or add character (remove old version if exists)
    const existingIndex = characters.findIndex(c => c.id === characterData.id);
    if (existingIndex >= 0) {
      characters[existingIndex] = characterData;
    } else {
      characters.unshift(characterData); // Add to beginning
    }

    await browserAPI.storage.local.set({ carmaclouds_characters: characters });
    console.log('✅ Character stored in local storage');

    // Store character in Supabase database
    statusDiv.textContent = 'Syncing to database...';

    if (typeof SupabaseTokenManager !== 'undefined') {
      const supabaseManager = new SupabaseTokenManager();

      // Get auth info
      const authResult = await browserAPI.storage.local.get(['diceCloudUserId', 'username']);

      const dbResult = await supabaseManager.storeCharacter({
        ...characterData,
        user_id_dicecloud: authResult.diceCloudUserId,
        username: authResult.username
      });

      if (dbResult.success) {
        console.log('✅ Character synced to database');
        statusDiv.textContent = '✅ Character synced successfully!';
        statusDiv.style.color = '#16a75a';
        btn.innerHTML = '✅ Synced!';

        // Reload the current adapter to show updated character
        const activeTab = document.querySelector('.tab-button.active');
        if (activeTab) {
          await switchTab(activeTab.dataset.tab);
        }
      } else {
        throw new Error(dbResult.error || 'Failed to store character');
      }
    } else {
      throw new Error('SupabaseTokenManager not available');
    }

    setTimeout(() => {
      btn.innerHTML = originalText;
      btn.disabled = false;
    }, 2000);

  } catch (error) {
    console.error('❌ Sync error:', error);
    statusDiv.textContent = `❌ Error: ${error.message}`;
    statusDiv.style.color = '#ff6b6b';
    btn.innerHTML = '❌ Failed';

    setTimeout(() => {
      btn.innerHTML = originalText;
      btn.disabled = false;
    }, 3000);
  }
}

// Start when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
