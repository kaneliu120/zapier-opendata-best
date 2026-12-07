'use strict';

module.exports = [
  { key: 'jobId', label: 'Job ID' },
  { key: 'site', label: 'Source' },
  { key: 'status', label: 'Status' },
  { key: 'done', label: 'Done', type: 'boolean' },
  { key: 'rowCount', label: 'Rows in This Step', type: 'integer' },
  { key: 'rowsBilled', label: 'Rows Charged', type: 'integer' },
  { key: 'chargedUsd', label: 'Charged (USD)', type: 'number' },
  { key: 'hasMore', label: 'Has More', type: 'boolean' },
  { key: 'nextOffset', label: 'Next Offset', type: 'integer' },
  { key: 'resultsUrl', label: 'Results URL' },
  { key: 'rowsJson', label: 'Rows (JSON)' },
];
