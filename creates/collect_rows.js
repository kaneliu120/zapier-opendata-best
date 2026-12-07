'use strict';

const {
  BASE_URL,
  MAX_ROWS_PER_CALL,
  WAIT_SEC,
  callTool,
  requireSlug,
  requireEndpoint,
  clampRows,
  buildArguments,
  schemaToFields,
  jobOutput,
  newRequestId,
} = require('../lib/api');
const jobSample = require('./job_sample');

const endpointFields = async (z, bundle) => {
  const site = String(bundle.inputData.site || '').trim().toLowerCase();
  const endpoint = String(bundle.inputData.endpoint || '').trim();
  if (!site || !endpoint) return [];
  const desc = await callTool(z, 'describe_source', { site });
  const ep = (desc.endpoints || {})[endpoint];
  return ep ? schemaToFields(ep.inputSchema) : [];
};

const perform = async (z, bundle) => {
  const site = requireSlug(z, bundle.inputData.site);
  const endpoint = requireEndpoint(z, bundle.inputData.endpoint);
  const args = buildArguments(z, bundle.inputData);
  const response = await z.request({
    url: `${BASE_URL}/s/${site}/v1/${endpoint}`,
    method: 'POST',
    params: { wait: WAIT_SEC },
    body: { ...args, maxResults: clampRows(bundle.inputData.max_rows), requestId: newRequestId() },
  });
  return jobOutput(response.data, site);
};

module.exports = {
  key: 'collect_rows',
  noun: 'Rows',
  display: {
    label: 'Collect Rows',
    description:
      'Collects rows of structured public web data from one data source. Every run starts a new collection job and each delivered row is charged to your OpenData balance.',
  },
  operation: {
    inputFields: [
      {
        key: 'site',
        label: 'Data Source',
        required: true,
        dynamic: 'new_source.id.site',
        altersDynamicFields: true,
        helpText: 'The source to collect from. Use Find Data Source to look one up by a category word.',
      },
      {
        key: 'endpoint',
        label: 'Endpoint',
        required: true,
        dynamic: 'list_endpoints.id.name',
        altersDynamicFields: true,
        helpText: 'What to collect from the source, for example search.',
      },
      endpointFields,
      {
        key: 'arguments_json',
        label: 'Additional Inputs (JSON)',
        type: 'text',
        required: false,
        helpText:
          'Optional JSON object for inputs not shown above, for example {"filters": {"remote": true}}. Values here override the fields above.',
      },
      {
        key: 'max_rows',
        label: 'Max Rows',
        type: 'integer',
        required: false,
        default: '5',
        helpText: `Most rows to collect in this run, 1 to ${MAX_ROWS_PER_CALL}. Each delivered row is charged at the source's price. Every run of this step starts a new collection job, so a Zap that runs on a schedule is charged on every run. Zero-row results, input errors, source errors and timeouts are never charged.`,
      },
    ],
    perform,
    sample: jobSample,
    outputFields: require('./job_output_fields'),
  },
};
