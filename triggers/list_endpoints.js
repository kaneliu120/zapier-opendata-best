'use strict';

const { callTool } = require('../lib/api');

// Feeds the Endpoint dropdown of Collect Rows; reads the Source chosen in that same step.
const perform = async (z, bundle) => {
  const site = String(bundle.inputData.site || '').trim().toLowerCase();
  if (!site) return [];
  const desc = await callTool(z, 'describe_source', { site });
  return Object.entries(desc.endpoints || {}).map(([name, ep]) => ({
    id: name,
    name: ep && ep.summary ? `${name}: ${ep.summary}` : name,
  }));
};

module.exports = {
  key: 'list_endpoints',
  noun: 'Endpoint',
  display: {
    label: 'List Endpoints',
    description: 'Lists the endpoints of one data source for dropdowns.',
    hidden: true,
  },
  operation: {
    perform,
    sample: { id: 'search', name: 'search: Search listings' },
  },
};
