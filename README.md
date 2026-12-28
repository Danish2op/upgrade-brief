# Upgrade Brief

Give it a public GitHub repository and two versions. Your own AI account reads the release notes in between and says what may break your code. Every finding carries a quote, and the page checks that the quote is really in what the model opened.

**It is a reading aid, not a replacement for a migration guide.** In a real test every quote was right, and some of the model's advice was wrong. See [Test results](#test-results).

It is built on [AI Connect](https://github.com/tensorpass/aiconnect), so the site holds no AI key and pays for no answers: the visitor connects AI Wallet or signs in with OpenRouter.

![An unfinished draft for a made up package: one quote found, one shown with the passage it was cut from, one not verified](docs/scripted-run.png)

*From a scripted model and a made up package, stopped on purpose during a repair to show all three outcomes of the check.*

## Why

Upgrading across 30 releases means reading 30 pages for the three lines that matter. A model can read them, but it can also invent a breaking change that sounds right. An invented quote is easy to catch by machine, so here a finding needs a quote to count as verified.

## Run it

You need Node.js 22.12 or later.

```bash
npm install
npm run dev        # http://localhost:5173
```

For the built app, run `npm run build && npm start` and open http://localhost:4173.

All settings are optional. Copy `.env.example` to `.env` to use them:

| Setting | What it does |
| --- | --- |
| `GITHUB_TOKEN` | Stays on the server. Raises GitHub's limit from 60 to 5,000 requests an hour. Give it no permissions |
| `VITE_TENSORPASS_SITE_KEY` | Public, and read when the page is built. Turns on TensorPass's sign in and free answers |
| `CLIENT_ADDRESS_HEADER` | For hosting behind a proxy: the header that holds the visitor's address |

## Try it

1. Open the Express example on the start page (4.22.3 to 5.0.0) and look at the release list. This needs no AI account.
2. Choose **Connect your AI**, then AI Wallet or OpenRouter. The model has to support tool calls.
3. Say how you use the package, for example `We use app.del(), req.param() and app.get('*')`.
4. Choose **Write brief**. Each release shows as it is read.
5. Open a source link and compare the quote.

There is no hosted demo yet. This is the release list for Express with real GitHub data, before an account is connected:

![Nine Express releases after 4.21.0, up to 5.1.0, with the Connect your AI button below](docs/express-releases.png)

## How it uses AI Connect

```mermaid
sequenceDiagram
    participant Page as Page (AI Connect loop)
    participant MCP as /api/mcp on this server
    participant GitHub
    participant AI as Visitor's AI account
    Page->>MCP: list_releases(repo, from, to)
    MCP->>GitHub: GET releases
    Page->>AI: question + tools
    AI-->>Page: read_release(tag)
    Page->>MCP: read_release(repo, tag)
    MCP-->>Page: notes, kept as evidence
    AI-->>Page: submit_brief(findings)
    Page->>Page: check schema and every quote
    Page-->>AI: "Finding 2: quote not found" (at most twice)
    AI-->>Page: submit_brief(repaired)
```

| Part of AI Connect | Used for |
| --- | --- |
| `AiConnectProvider`, `ConnectButton`, `useAiConnect` | Connecting the visitor's account, and showing which one answers |
| `runConversation` | The loop between the model and the tools, in the browser |
| `McpToolSource` | Calling this site's MCP server, for the page and for the model |
| `ToolSource` | `BriefTools`, which narrows the tools for one run |
| `createChatGuard` | Checking the visitor's text and wrapping tool results as data |
| `failureText` | Saying in plain words why an account did not answer |

- **`server/`** is a stateless MCP server with four read only tools. `releases.ts` works out the range: several packages in one repository, backports published out of order, pre-releases.
- **`src/brief/briefTools.ts`** wraps those tools. The model cannot choose the repository or open a release outside the range. It also keeps the last steps of a run for handing in, so a long range still ends in a brief.
- **`src/brief/quote.ts`** looks for a quote in the Markdown and in the text a reader sees. Formatting may differ. Words, order, numbers, names and letter case may not, except a capital at the start.
- **`submit_brief`** is a tool that runs in the page. A brief with a bad quote goes back to the model as a tool error that points to the closest passage.

If you stop a run, or the account hits its limit during a repair, the last checked draft stays on the page, marked as unfinished.

## What "Quote found" means

It proves where a finding comes from. It does not prove that the model understood it, that its advice is right, or that it found everything. The page labels the advice as not checked. When a quote leaves out part of its sentence, the page shows the whole passage, so a dropped "not" is visible. The page also lists the releases that were not read in full.

## Test results

On 28 December 2026, on Windows 11 with Node.js 22.17:

| Check | Result | What is real |
| --- | --- | --- |
| Unit tests | 172 of 172 pass | AI Connect's conversation loop and MCP client, this server's handler. GitHub and the model are played |
| Browser tests | 26 of 26 pass (13 on desktop and phone) | The built page and server. GitHub, the wallet and the model are played |
| Live GitHub check | Pass | GitHub, the server and the quote check. A script stands in for the model |
| Real run, Express 4.22.3 to 5.0.0 | Completed. Six of six quotes found, two of them compared with GitHub by hand | Everything, with a free model, on an earlier version of the quote check |
| Real run, Express 4.21.0 to 5.1.0 | **Completed, but not a quality pass** | Everything, with a free model |

The live check read all 61 Fastify releases from 4.0.0 to 5.0.0 within one run's steps. On the notes of Express and Fastify it also tried the quote check itself: 1,374 of 1,375 copied lines were found, and all 3,819 altered ones (a changed number, a missing word, an added "not") were refused. These are simple edits made by a script, not mistakes of a real model.

### The real run that fell short

In the second real run, the model read 3 of the 9 releases in full. All 7 quotes were found, and the brief still had three faults:

| What the brief did | What is right | Where that is written |
| --- | --- | --- |
| Suggested `app.all("/*")` | Express 5 needs a named wildcard, such as `/*splat` | [Migration guide](https://expressjs.com/en/guide/migrating-5.html), not the release notes |
| Said status codes are limited to 100 to 599 | 100 to 999 | Migration guide, not the release notes |
| Left out the Node.js 18 minimum | Express 5 needs Node.js 18 or later | The v5.0.0 release notes |

So the quote check did its job and could not catch these: two were advice the model added in its own words, and one was missing. After this run the page began to label advice as not checked. Making the model read more of a range, and reading migration guides, are the next things to improve.

```bash
npm run check      # lint, types, unit tests, build
npm run e2e        # Chromium, desktop and phone; first: npx playwright install chromium
npm run live       # real GitHub through a running `npm start`
```

## Limits

- **A brief can be wrong or incomplete**, as the real run above shows. Two runs with a free model say little about other models.
- It does not read migration guides, even when the release notes link to one.
- It reads GitHub releases, not CHANGELOG files. Some projects, Vite among them, only link to a changelog from their releases.
- It reads the newest 500 releases of a repository, and says when there may be more.
- A run has 11 steps for reading, with up to 8 calls each. In a very long range, some releases stay unread and are listed.
- It reads the description of an issue, not its comments. Anyone can write an issue, so check who did.
- Without `GITHUB_TOKEN`, everyone on one server shares GitHub's 60 requests an hour.
- The rate limit (120 requests a minute for each visitor) and the cache live in one server process.
- Safari and Firefox were not tested.

## How it was made

Claude Opus 5.6 wrote the code, the tests and this page from a brief by Danish Sharma, who ran it with a real account. A separate Claude agent reviewed the code twice.

## License

MIT
