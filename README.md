# OpenData Best for Zapier

Zapier integration for [OpenData Best](https://shop.opendata.best), a structured public web data
API. Find a data source in the catalog and collect rows from it (product prices, marketplace and
property listings, hotel rates, job postings, business directory records), one entity per row.

## What it adds to Zapier

| Type | Name | Charged |
|---|---|---|
| Trigger | New Data Source: a source is added to the catalog | Free |
| Search | Find Data Source: look up sources by a category or source word | Free |
| Action | Collect Rows: collect up to 20 rows from one endpoint of a source | Per delivered row |
| Action | Get Job Results: read more rows of a Collect Rows job that was still running | Rows delivered for the first time |

Collect Rows shows the inputs of the chosen endpoint as fields. Inputs that are not shown (nested
objects) go into **Additional Inputs (JSON)**.

Collect Rows waits up to 20 seconds, because Zapier stops an action after 30. If the job is still
running, the step returns its **Job ID** with `done: false`; add a Delay step and then
**Get Job Results** with that Job ID and **Next Offset**.

## Connect

Create an API key (it starts with `odk_`) on the
[OpenData Best API keys page](https://shop.opendata.best/pages/account/ai) and paste it when Zapier
asks for it.

## Pricing

Each delivered row is charged to your prepaid OpenData balance at the price shown in the
catalog. Every Collect Rows run starts a new collection job and is charged for the rows it
delivers, so a Zap that runs Collect Rows on a schedule (for example with Schedule by Zapier) is
charged on every run; set Max Rows to what you need. Zero-row results, input errors, source errors and timeouts are never charged. If a job
stops partway, you pay only for the rows already delivered. The same balance pays for data file
orders in the shop; top it up on the [Balance page](https://shop.opendata.best/pages/account/balance). The number of sources changes over time; the live list is at
<https://ai.opendata.best/packs>.

## Development

Needs Node.js 22 and the [Zapier Platform CLI](https://docs.zapier.com/integrations/build-cli/overview).

```bash
npm ci
npm test                       # unit tests with mocked HTTP, no network
zapier-platform validate       # schema and style checks
zapier-platform push           # upload a new version (needs a deploy key in ~/.zapierrc)
```

## License

MIT
