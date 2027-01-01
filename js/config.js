// The publishable key is meant to be public: on its own it cannot read or change any data.
// Access needs the passcode. Never put a secret or service_role key here.
globalThis.TRACKER_CONFIG = {
  url: 'SUPABASE_URL',
  key: 'SUPABASE_PUBLISHABLE_KEY',
  // The one shared login. Its password, set in Supabase, is the passcode.
  email: 'shared@example.com',
};
