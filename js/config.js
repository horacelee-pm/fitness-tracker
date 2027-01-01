// The publishable key is meant to be public: on its own it cannot read or change any data.
// Access needs the passcode. Never put a secret or service_role key here.
globalThis.TRACKER_CONFIG = {
  url: 'https://kkqctbgiqvsoshhamkwa.supabase.co',
  key: 'sb_publishable_XBM90aj-jQUulRzV6E2AtA_BOQ8uApp',
  // The one shared login. Its password, set in Supabase, is the passcode.
  email: 'shared@example.com',
};
