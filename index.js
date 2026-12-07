'use strict';

const { version } = require('./package.json');
const { version: platformVersion } = require('zapier-platform-core');

const authentication = require('./authentication');
const { addApiKey, handleErrors } = require('./lib/api');
const newSource = require('./triggers/new_source');
const listVerticals = require('./triggers/list_verticals');
const listEndpoints = require('./triggers/list_endpoints');
const findSource = require('./searches/find_source');
const collectRows = require('./creates/collect_rows');
const getJobResults = require('./creates/get_job_results');

module.exports = {
  version,
  platformVersion,
  authentication,
  beforeRequest: [addApiKey],
  afterResponse: [handleErrors],
  triggers: {
    [newSource.key]: newSource,
    [listVerticals.key]: listVerticals,
    [listEndpoints.key]: listEndpoints,
  },
  searches: {
    [findSource.key]: findSource,
  },
  creates: {
    [collectRows.key]: collectRows,
    [getJobResults.key]: getJobResults,
  },
};
