'use strict';

const { KEYS_URL, callTool } = require('./lib/api');

const test = async (z, bundle) => {
  const key = String(bundle.authData.api_key || '').trim();
  if (!key.startsWith('odk_')) {
    throw new z.errors.Error(`OpenData Shop API keys start with odk_. Create one at ${KEYS_URL}.`, 'AuthenticationError', 401);
  }
  return callTool(z, 'get_account_usage', {});
};

module.exports = {
  type: 'custom',
  fields: [
    {
      key: 'api_key',
      label: 'API Key',
      type: 'password',
      required: true,
      helpText: `Create an API key (it starts with \`odk_\`) on the [OpenData Shop API keys page](${KEYS_URL}). Rows you collect are charged to the OpenData balance of that account.`,
    },
  ],
  test,
  connectionLabel: (z, bundle) => {
    const key = String(bundle.authData.api_key || '').trim();
    return key ? `API key ending in ${key.slice(-4)}` : 'OpenData Shop';
  },
};
