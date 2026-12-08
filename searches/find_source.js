'use strict';

const { callTool } = require('../lib/api');

const perform = async (z, bundle) => {
  const args = { query: String(bundle.inputData.query || '').trim(), limit: 10 };
  const category = String(bundle.inputData.category || '').trim();
  if (category) args.category = category;
  const found = await callTool(z, 'search_sources', args);
  return (found.matches || []).map((m) => ({
    id: m.site,
    site: m.site,
    title: m.title,
    category: m.category,
    vertical: m.vertical,
    description: m.shortDescription,
    endpoints: (m.endpoints || []).join(', '),
    unitPriceUsd: typeof m.unitPriceMicrousd === 'number' ? m.unitPriceMicrousd / 1e6 : null,
    maxRowsPerCall: m.maxRows,
  }));
};

module.exports = {
  key: 'find_source',
  noun: 'Data Source',
  display: {
    label: 'Find Data Source',
    description: 'Finds a data source in the OpenData Shop catalog by a category or source word. Free.',
  },
  operation: {
    inputFields: [
      {
        key: 'query',
        label: 'Search Words',
        required: true,
        helpText: 'A category or source word, for example jobs, hotels or real estate. Every word must match.',
      },
      {
        key: 'category',
        label: 'Category',
        required: false,
        helpText: 'Optional exact category, for example Jobs, eCommerce or Travel.',
      },
    ],
    perform,
    sample: {
      id: 'example-source',
      site: 'example-source',
      title: 'Example Job Listings',
      category: 'Jobs',
      vertical: 'jobs',
      description: 'Public job postings, one row per posting.',
      endpoints: 'search',
      unitPriceUsd: 0.005,
      maxRowsPerCall: 20,
    },
    outputFields: [
      { key: 'id', label: 'ID' },
      { key: 'site', label: 'Source' },
      { key: 'title', label: 'Title' },
      { key: 'category', label: 'Category' },
      { key: 'vertical', label: 'Vertical' },
      { key: 'description', label: 'Description' },
      { key: 'endpoints', label: 'Endpoints' },
      { key: 'unitPriceUsd', label: 'Price per Row (USD)', type: 'number' },
      { key: 'maxRowsPerCall', label: 'Max Rows per Call', type: 'integer' },
    ],
  },
};
