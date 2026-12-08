'use strict';

const { BASE_URL } = require('../lib/api');

const perform = async (z, bundle) => {
  const response = await z.request({ url: `${BASE_URL}/packs` });
  const packs = (response.data && response.data.packs) || [];
  const vertical = String(bundle.inputData.vertical || '').trim().toLowerCase();
  const sources = [];
  for (const pack of packs) {
    if (vertical && pack.vertical !== vertical) continue;
    for (const site of pack.sites || []) {
      sources.push({ id: site, site, vertical: pack.vertical, packMcpUrl: pack.mcpUrl });
    }
  }
  return sources;
};

module.exports = {
  key: 'new_source',
  noun: 'Data Source',
  display: {
    label: 'New Data Source',
    description: 'Triggers when a data source is added to the OpenData Shop catalog.',
  },
  operation: {
    inputFields: [
      {
        key: 'vertical',
        label: 'Vertical',
        dynamic: 'list_verticals.id.name',
        required: false,
        helpText: 'Only trigger for sources in this vertical, for example jobs or real estate. Leave empty for all.',
      },
    ],
    perform,
    sample: {
      id: 'example-source',
      site: 'example-source',
      vertical: 'jobs',
      packMcpUrl: 'https://ai.opendata.best/pack/jobs/mcp',
    },
    outputFields: [
      { key: 'id', label: 'ID' },
      { key: 'site', label: 'Source' },
      { key: 'vertical', label: 'Vertical' },
      { key: 'packMcpUrl', label: 'Vertical MCP URL' },
    ],
  },
};
