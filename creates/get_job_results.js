'use strict';

const { BASE_URL, MAX_ROWS_PER_CALL, WAIT_SEC, requireSlug, requireJobId, jobOutput } = require('../lib/api');
const jobSample = require('./job_sample');

const perform = async (z, bundle) => {
  const site = requireSlug(z, bundle.inputData.site);
  const jobId = requireJobId(z, bundle.inputData.job_id);
  const offset = Math.max(0, Math.trunc(Number(bundle.inputData.offset) || 0));
  const response = await z.request({
    url: `${BASE_URL}/s/${site}/v1/jobs/${encodeURIComponent(jobId)}/results`,
    method: 'GET',
    params: { offset, limit: MAX_ROWS_PER_CALL, wait: WAIT_SEC },
  });
  return jobOutput(response.data, site);
};

module.exports = {
  key: 'get_job_results',
  noun: 'Job Results',
  display: {
    label: 'Get Job Results',
    description:
      'Reads more rows of a Collect Rows job that was still running. Only rows delivered for the first time are charged.',
  },
  operation: {
    inputFields: [
      {
        key: 'site',
        label: 'Data Source',
        required: true,
        dynamic: 'new_source.id.site',
        helpText: 'The same source used in Collect Rows.',
      },
      {
        key: 'job_id',
        label: 'Job ID',
        required: true,
        helpText: 'The Job ID returned by Collect Rows.',
      },
      {
        key: 'offset',
        label: 'Offset',
        type: 'integer',
        required: false,
        default: '0',
        helpText: 'Rows already read. Use Next Offset from the previous step.',
      },
    ],
    perform,
    sample: jobSample,
    outputFields: require('./job_output_fields'),
  },
};
