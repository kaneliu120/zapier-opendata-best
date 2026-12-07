'use strict';

const { BASE_URL } = require('../lib/api');

const perform = async (z) => {
  const response = await z.request({ url: `${BASE_URL}/packs` });
  const packs = (response.data && response.data.packs) || [];
  return packs.map((pack) => ({
    id: pack.vertical,
    name: `${pack.vertical} (${pack.siteCount} sources)`,
  }));
};

module.exports = {
  key: 'list_verticals',
  noun: 'Vertical',
  display: {
    label: 'List Verticals',
    description: 'Lists catalog verticals for dropdowns.',
    hidden: true,
  },
  operation: {
    perform,
    sample: { id: 'jobs', name: 'jobs (12 sources)' },
  },
};
