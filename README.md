# Upgrade Brief

Give it a public GitHub repository and two versions. Your own AI account reads the release notes in between and hands back what may break your code. Every finding carries a quote, and the page checks that the quote is really in the notes the model opened.

It is built on [AI Connect](https://github.com/tensorpass/aiconnect), so the site holds no AI key: the visitor connects AI Wallet or signs in with OpenRouter.

![A brief for a made up package, written by the scripted model of the browser tests](docs/scripted-run.png)

*The picture comes from the browser tests, with a made up package and a scripted model.*

## Why

Upgrading across 30 releases means reading 30 pages for the three lines that matter. A model can read them, but it can also invent a breaking change that sounds right. A made up quote is easy to catch by machine, so this app makes the quote the price of every finding.

## Run it

You need Node.js 22.12 or later.

```bash
npm install
npm run dev        # http://localhost:5173
```

1. Enter `expressjs/express`, `4.21.0` and `5.1.0`, then **Find releases**. This part needs no AI account.
2. **Connect your AI** with [AI Wallet](https://tensorpass.app/wallet) or OpenRouter.
3. Describe how you use the package if you like, then **Write brief**.

Both settings in `.env.example` are optional. `GITHUB_TOKEN` stays on the server and raises GitHub's limit from 60 to 5,000 requests an hour. Give it no permissions. `VITE_TENSORPASS_SITE_KEY` is public and turns on TensorPass's sign in and free answers.

`npm run build && npm start` serves the built page and the API on port 4173.

## How it works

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

- **`server/`** is a stateless MCP server with four read only tools. `releases.ts` works out the range: several packages in one repository, backports published out of order, pre-releases.
- **`src/brief/briefTools.ts`** wraps those tools for the model. It removes the `repo` argument and sets it itself, opens only releases inside the range, and records what was read.
- **`src/brief/evidence.ts`** and **`quote.ts`** check a quote against that record. Formatting and line breaks may differ. Words, order and numbers may not.
- **`submit_brief`** is a tool that runs in the page. A structured answer as a tool call works with any model that calls tools, and a rejected brief goes back to the model as an ordinary tool error.

## What a check mark means

A found quote proves where a finding comes from. It does not prove that the model understood it, or that it found everything. The page says how many releases were read in full, and shows a quote it could not find as not verified.

## Limits

- It reads GitHub releases, not CHANGELOG files. Some projects, Vite among them, only link to a changelog from their releases, so there is little to read.
- It reads the newest 500 releases of a repository and warns when that may not reach your version.
- It reads the description of an issue, not its comments.
- The rate limit and the cache live in one server process.

## Tests

```bash
npm run check      # lint, types, unit tests, build
npm run e2e        # Chromium, desktop and phone; first: npx playwright install chromium
npm run live       # real GitHub through a running `npm start`
```

The unit tests run AI Connect's real conversation loop and its MCP client against this server's real handler. GitHub, the wallet and the model are played in the automated tests, so they do not show how a real model performs.

## License

MIT
