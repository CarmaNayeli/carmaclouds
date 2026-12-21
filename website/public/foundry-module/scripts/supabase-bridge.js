/**
 * Supabase Bridge
 * Connects Foundry module to Supabase for character data sync
 * Replaces direct extension communication with database-mediated sync
 */

export class SupabaseBridge {
  constructor() {
    // Shared CarmaClouds Supabase instance
    this.supabaseUrl = 'https://luiesmfjdcmpywavvfqm.supabase.co';
    this.supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx1aWVzbWZqZGNtcHl3YXZ2ZnFtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk4ODYxNDksImV4cCI6MjA4NTQ2MjE0OX0.oqjHFf2HhCLcanh0HVryoQH7iSV7E9dHHZJdYehxZ0U';
    this.supabase = null;
    this.connected = false;
  }

  /**
   * Initialize Supabase connection
   */
  async initialize() {
    console.log('FoundCloud | Initializing Supabase bridge...');

    try {
      // Load Supabase client from CDN
      await this.loadSupabaseClient();

      // Create Supabase client
      this.supabase = window.supabase.createClient(
        this.supabaseUrl,
        this.supabaseAnonKey
      );

      // Test connection
      const { error } = await this.supabase
        .from('clouds_characters')
        .select('count')
        .limit(1);

      if (error) {
        console.error('FoundCloud | Supabase connection test failed:', error);
        this.connected = false;
      } else {
        this.connected = true;
        console.log('FoundCloud | Supabase connected successfully');
      }

      // Check for existing session
      const { data: { session } } = await this.supabase.auth.getSession();
      if (session) {
        console.log('FoundCloud | Already signed in');
      }

    } catch (error) {
      console.error('FoundCloud | Failed to initialize Supabase:', error);
      this.connected = false;
    }
  }

  /**
   * Sign in with email and password
   * @param {string} email - User email
   * @param {string} password - User password
   * @returns {Promise<object>}
   */
  async signIn(email, password) {
    if (!this.supabase) {
      throw new Error('Not connected to the CarmaClouds cloud');
    }

    const { data, error } = await this.supabase.auth.signInWithPassword({
      email: email,
      password: password
    });

    if (error) {
      console.error('FoundCloud | Sign in failed:', error);
      if (/email not confirmed/i.test(error.message || '')) {
        throw new Error('this email is not confirmed yet. Click the link in the email from CarmaClouds, then sign in again.');
      }
      throw error;
    }

    console.log('FoundCloud | Signed in');
    return data;
  }

  /**
   * Sign up with email and password
   * @param {string} email - User email
   * @param {string} password - User password
   * @returns {Promise<object>}
   */
  async signUp(email, password) {
    if (!this.supabase) {
      throw new Error('Not connected to the CarmaClouds cloud');
    }

    const { data, error } = await this.supabase.auth.signUp({
      email: email,
      password: password,
      options: { emailRedirectTo: 'https://carmaclouds.com/confirmed' }
    });

    if (error) {
      console.error('FoundCloud | Sign up failed:', error);
      throw error;
    }

    console.log('FoundCloud | Signed up');
    return data;
  }

  /**
   * Sign out current user
   * @returns {Promise<void>}
   */
  async signOut() {
    if (!this.supabase) {
      throw new Error('Not connected to the CarmaClouds cloud');
    }

    const { error } = await this.supabase.auth.signOut();

    if (error) {
      console.error('FoundCloud | Sign out failed:', error);
      throw error;
    }

    console.log('FoundCloud | User signed out');
  }

  /**
   * Get current auth session
   * @returns {Promise<object|null>}
   */
  async getSession() {
    if (!this.supabase) {
      throw new Error('Not connected to the CarmaClouds cloud');
    }

    const { data: { session }, error } = await this.supabase.auth.getSession();

    if (error) {
      console.error('FoundCloud | Failed to get session:', error);
      return null;
    }

    return session;
  }

  /**
   * Check if user is authenticated
   * @returns {Promise<boolean>}
   */
  async isAuthenticated() {
    const session = await this.getSession();
    return session !== null;
  }

  /**
   * Load the Supabase client library that ships with this module (build.js copies it in)
   * @returns {Promise<void>}
   */
  async loadSupabaseClient() {
    // Check if already loaded
    if (window.supabase) {
      console.log('FoundCloud | Supabase client already loaded');
      return;
    }

    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('./vendor/supabase.js', import.meta.url).href;
      script.onload = () => {
        console.log('FoundCloud | Supabase client loaded');
        resolve();
      };
      script.onerror = () => {
        reject(new Error('Failed to load a part of FoundCloud'));
      };
      document.head.appendChild(script);
    });
  }

  /**
   * Check if connected to Supabase
   * @returns {boolean}
   */
  isConnected() {
    return this.connected;
  }

  /**
   * Get all characters from Supabase
   * @returns {Promise<Array>}
   */
  async getCharacters() {
    if (!this.isConnected()) {
      throw new Error('Not connected to the CarmaClouds cloud');
    }

    try {
      // Get current authenticated user
      const session = await this.getSession();

      // REQUIRE authentication for privacy
      if (!session) {
        console.warn('FoundCloud | Not authenticated - cannot load characters');
        ui.notifications.warn('FoundCloud: Please log in to view your characters.');
        return [];
      }

      const userId = session.user.id;

      const query = this.supabase
        .from('clouds_characters')
        .select('id, dicecloud_character_id, character_name, level, race, class, updated_at, platform, supabase_user_id')
        .contains('platform', ['foundcloud'])
        .eq('supabase_user_id', userId)
        .order('character_name', { ascending: true });

      const { data, error } = await query;

      if (error) {
        console.error('FoundCloud | Failed to fetch characters:', error);
        throw error;
      }

      console.log(`FoundCloud | Found ${data?.length || 0} characters in Supabase`);
      return data || [];

    } catch (error) {
      console.error('FoundCloud | Error fetching characters:', error);
      throw error;
    }
  }

  /**
   * Get specific character by DiceCloud ID
   * @param {string} diceCloudId - DiceCloud character ID
   * @returns {Promise<object>}
   */
  async getCharacter(diceCloudId) {
    if (!this.isConnected()) {
      throw new Error('Not connected to the CarmaClouds cloud');
    }

    try {
      const { data, error } = await this.supabase
        .from('clouds_characters')
        .select('*')
        .eq('dicecloud_character_id', diceCloudId)
        .single();

      if (error) {
        console.error('FoundCloud | Failed to fetch character:', error);
        throw error;
      }

      if (!data) {
        throw new Error('Character not found in your CarmaClouds account');
      }

      console.log(`FoundCloud | Fetched character: ${data.character_name}`);
      return data;

    } catch (error) {
      console.error('FoundCloud | Error fetching character:', error);
      throw error;
    }
  }

  /** One of the signed-in user's own characters, only these fields of it. */
  async readOwn(diceCloudId, fields) {
    const session = await this.getSession();
    if (!session) throw new Error('Please sign in first.');
    const { data, error } = await this.supabase
      .from('clouds_characters')
      .select(fields)
      .eq('dicecloud_character_id', diceCloudId)
      .eq('supabase_user_id', session.user.id)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  /** What every sheet saved for this character during play. */
  async readLiveState(diceCloudId) {
    return (await this.readOwn(diceCloudId, 'live_state'))?.live_state || {};
  }

  /** When Sync was last pressed on any sheet, whether this one has saved anything, and what the player chose on the others. */
  async readSyncTimes(diceCloudId) {
    const row = await this.readOwn(diceCloudId, 'sharedAt:live_state->shared->at,offered:live_state->foundcloud->play->hp'
      + ',roll20Chosen:live_state->rollcloud->state->lists->chosen,roll20Sync:live_state->rollcloud->state->lists->switchSync'
      + ',owlbearChosen:live_state->owlcloud->state->chosen,owlbearSync:live_state->owlcloud->state->sync');
    // Someone else's character: nothing to take, nothing to save.
    return {
      sharedAt: row?.sharedAt || 0,
      offered: !row || !!row.offered,
      others: [
        { name: 'Roll20', chosen: row?.roll20Chosen, sync: row?.roll20Sync },
        { name: 'Owlbear Rodeo', chosen: row?.owlbearChosen, sync: row?.owlbearSync },
      ],
    };
  }

  /** Save one record of live_state: 'foundcloud' is this sheet's, 'shared' goes to all of them. */
  async saveLiveState(diceCloudId, app, record) {
    const { data, error } = await this.supabase.rpc('save_live_state', {
      p_dicecloud_character_id: diceCloudId, p_app: app, p_state: record,
    });
    if (error) throw error;
    if (data !== true && app === 'shared') throw new Error('this character is not in your cloud account');
  }

  /**
   * Get character by Supabase UUID
   * @param {string} uuid - Supabase character UUID
   * @returns {Promise<object>}
   */
  async getCharacterByUuid(uuid) {
    if (!this.isConnected()) {
      throw new Error('Not connected to the CarmaClouds cloud');
    }

    try {
      const { data, error } = await this.supabase
        .from('clouds_characters')
        .select('*')
        .eq('id', uuid)
        .single();

      if (error) {
        console.error('FoundCloud | Failed to fetch character by UUID:', error);
        throw error;
      }

      if (!data) {
        throw new Error('Character not found in your CarmaClouds account');
      }

      return data;

    } catch (error) {
      console.error('FoundCloud | Error fetching character by UUID:', error);
      throw error;
    }
  }

  /**
   * Search characters by name
   * @param {string} searchTerm - Search term
   * @returns {Promise<Array>}
   */
  async searchCharacters(searchTerm) {
    if (!this.isConnected()) {
      throw new Error('Not connected to the CarmaClouds cloud');
    }

    try {
      // Get current authenticated user
      const session = await this.getSession();

      // REQUIRE authentication for privacy
      if (!session) {
        console.warn('FoundCloud | Not authenticated - cannot search characters');
        return [];
      }

      const userId = session.user.id;

      const { data, error } = await this.supabase
        .from('clouds_characters')
        .select('id, dicecloud_character_id, character_name, level, race, class, platform')
        .contains('platform', ['foundcloud'])
        .eq('supabase_user_id', userId)
        .ilike('character_name', `%${searchTerm}%`)
        .order('character_name', { ascending: true });

      if (error) {
        console.error('FoundCloud | Failed to search characters:', error);
        throw error;
      }

      return data || [];

    } catch (error) {
      console.error('FoundCloud | Error searching characters:', error);
      throw error;
    }
  }

  /**
   * Subscribe to character updates in real-time
   * @param {string} diceCloudId - DiceCloud character ID
   * @param {Function} callback - Callback function when character updates
   * @returns {object} Subscription object
   */
  subscribeToCharacter(diceCloudId, callback) {
    if (!this.isConnected()) {
      console.warn('FoundCloud | Cannot subscribe: not connected to Supabase');
      return null;
    }

    const subscription = this.supabase
      .channel(`character-${diceCloudId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'clouds_characters',
          filter: `dicecloud_character_id=eq.${diceCloudId}`
        },
        (payload) => {
          console.log('FoundCloud | Character updated in Supabase:', payload);
          callback(payload.new);
        }
      )
      .subscribe();

    return subscription;
  }

  /**
   * Unsubscribe from character updates
   * @param {object} subscription - Subscription object
   */
  unsubscribe(subscription) {
    if (subscription) {
      subscription.unsubscribe();
    }
  }

  /**
   * Check if browser extension has recently updated a character
   * @param {string} diceCloudId - DiceCloud character ID
   * @param {number} withinMinutes - Check if updated within X minutes
   * @returns {Promise<boolean>}
   */
  async isRecentlyUpdated(diceCloudId, withinMinutes = 5) {
    try {
      const character = await this.getCharacter(diceCloudId);
      if (!character || !character.updated_at) {
        return false;
      }

      const updatedAt = new Date(character.updated_at);
      const now = new Date();
      const diffMinutes = (now - updatedAt) / (1000 * 60);

      return diffMinutes <= withinMinutes;

    } catch (error) {
      console.error('FoundCloud | Error checking character update time:', error);
      return false;
    }
  }

  /**
   * Get character update timestamp
   * @param {string} diceCloudId - DiceCloud character ID
   * @returns {Promise<Date|null>}
   */
  async getLastUpdateTime(diceCloudId) {
    try {
      const { data, error } = await this.supabase
        .from('clouds_characters')
        .select('updated_at')
        .eq('dicecloud_character_id', diceCloudId)
        .single();

      if (error || !data) {
        return null;
      }

      return new Date(data.updated_at);

    } catch (error) {
      console.error('FoundCloud | Error fetching last update time:', error);
      return null;
    }
  }

  /**
   * Test connection to Supabase
   * @returns {Promise<boolean>}
   */
  async testConnection() {
    try {
      const { error } = await this.supabase
        .from('clouds_characters')
        .select('count')
        .limit(1);

      return !error;

    } catch (error) {
      console.error('FoundCloud | Connection test failed:', error);
      return false;
    }
  }
}
