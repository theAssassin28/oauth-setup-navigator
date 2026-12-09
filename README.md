# OAuth Setup Navigator

Evidence-backed guides for registering your own provider OAuth app and getting it approved, for teams building AI agents. Works with Composio: it reads Composio's toolkit docs for managed-auth status and switching costs.
Five hand-verified guides cover five different failure modes, and a live 4-stage research agent handles any other app in about 20–50 seconds. Its accuracy is measured against those five on `/audit`.

**Live URL:** https://composio-oauth-setup-navigator.vercel.app (Vercel Hobby + Upstash free). Start with the [sample walkthrough](https://composio-oauth-setup-navigator.vercel.app/walkthrough).
**Source:** https://github.com/theAssassin28/oauth-setup-navigator (public).

### 60-second demo path
1. **Home:** filter the grid to **Hard**, then open **Gmail**. Read *Do this first*: launch on managed auth and start verification today.
2. **Triage callout:** "Do you need your own OAuth app right now?", with Composio's reconnect/trigger migration warning and the exact redirect-URI note.
3. **Scorecard and steps:** every metric and step carries a confidence badge and links to its source (`s1`, `s2` and so on).
4. **How this was verified** (bottom drawer): live HTTP status of every source, plus what couldn't be verified.
5. **X guide:** the Gated case (pay-per-usage credits, no managed fallback). **Slack:** a copyable app manifest.
6. Back home, open the featured **Notion** card: a guide the agent built on the live site, with 6 of 6 steps citing their sources. Then type an app that isn't in the grid and press *Generate live guide*. Watch Research → Probe → Structure → Verify (20–50 s). Apps that publish an OpenID discovery document (Calendly, Linear) get their real endpoints and PKCE support as **Tested live**.
   If the shared free Gemini quota is spent, a form appears to run that one generation with your own free key (see *Your own Gemini key* below).
7. **/audit:** field-by-field agreement between the live agent and the curated guides.

---

## Setup

```bash
npm install
cp .env.example .env.local   # then fill in keys
npm run dev
```

| Variable | Required | Notes |
|---|---|---|
| `GEMINI_API_KEY` | For live generation | Server-side only. **Google Search grounding on Gemini 3+ models is not available on the free tier.** You get 5,000 grounded searches a month free on a paid key, then $14 per 1,000. |
| `GEMINI_MODEL` | No | Stage 3 (JSON mode). Default `gemini-3.5-flash-lite`, the cheapest stable Flash-family model. |
| `GEMINI_RESEARCH_MODEL` | No | Stage 1 (Search grounding). Default `gemini-2.5-flash-lite` (free Search grounding on the v1beta API). When its daily quota is spent, research tries `gemini-2.5-flash`, then `gemini-flash-latest`, and if all are refused the UI says the daily quota is used up. Set it to a 3.x model on a paid key. |

**Free-tier limits (checked 2026-12-08):** 20 requests per model per day. One live guide uses 1 to 3 research calls (it retries with a narrower search prompt when the answer isn't grounded) and 1 to 2 structure calls, so a free key gives roughly 6 to 10 live guides a day. Transient 429/503 errors are retried with backoff, and when the daily quota runs out the UI says so and shows the reset time.
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | For deploy | Without them the app falls back to an in-memory store and rate limiter, and logs a warning. That works locally, but share links won't survive restarts or work across instances. |

Without a Gemini key, the curated guides, directory, audit page and API all work. Live generation returns a clear "not configured" message.

### Scripts
| Command | What it does |
|---|---|
| `npx tsx scripts/validate-data.ts` | Zod-validates every JSON file in `/data`. Also fails on uncited metrics and on curated flags that disagree with `/data/guides`. |
| `npx tsx scripts/generate.ts "Linear"` | Runs the live pipeline from the CLI (`--out guide.json` saves it). Without a key, it still runs the probe stage live. |
| `npx tsx scripts/verify-curated.ts` | Re-runs Stage 4 URL checks on curated guides and writes the HTTP statuses back. |
| `npx tsx scripts/audit.ts [slug…]` | Runs the accuracy audit and writes `data/audit.json` plus the raw live guides to `data/audit-live/`. Manual notes are preserved. Apps you don't name keep their previous rows. |
| `npm test` | Unit tests for the evidence rule and source classification. |
| `npx tsx scripts/audit.ts --rescore` | Re-applies the comparison rules to the saved live outputs. Makes no Gemini calls. |

### Deploy

Vercel Hobby (free): import the repo, set the env vars below as **Environment Variables** (never `NEXT_PUBLIC_*`), and deploy. `/api/generate` sets `maxDuration = 60` and `runtime = "nodejs"`; the pipeline's budget is 55s.

| Variable | Value |
|---|---|
| `GEMINI_API_KEY` | Your key. Mark it **Sensitive** in Vercel. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | From a free Upstash Redis database (REST API section). Mark the token **Sensitive**. |
| `GEMINI_MODEL`, `GEMINI_RESEARCH_MODEL` | Optional. Leave unset for the defaults. |

**Function region:** `vercel.json` pins functions to `bom1` (Mumbai), close to the Upstash database (ap-south-1). It was first added to rule out location when production searches returned no sources; that turned out to be the prompt (see Limitations), not the region.

**Your own Gemini key (fallback):** if the shared free quota is spent (or the server has no key), the generator shows a password field. The key is sent once, in an `x-gemini-key` header, for that request only. The server checks its shape, runs that one pipeline with it through an `AsyncLocalStorage` context (`withGeminiKey` in `lib/gemini.ts`), and never stores, caches, logs or returns it; the page keeps it only in component state. The 15-runs-per-hour IP limit still applies. Reviewers can also clone the repo and set their own `GEMINI_API_KEY`.

**Keeping the key server-side:** the key is only read in `lib/gemini.ts`, which only server code imports (the API route and scripts). `.env*` is gitignored except `.env.example`, which has empty values. `npm run build` runs `scripts/check-secrets.mjs` after `next build`, and the build fails if a Google API key pattern or the actual key or token value appears anywhere in `.next/static`.

---

## Grading criteria → features

| Goal | Where it shows up |
|---|---|
| **Understanding of the developer's problem** | Every guide opens with **Do this first** and a **"Do you need your own OAuth app right now?"** triage callout. The callout covers managed vs. bring-your-own auth, Composio's warning that switching later forces reconnects and recreated triggers, and the redirect-URI note. The five curated apps each show a different failure mode (clean baseline, config-as-code, security review, hidden connection cap, paywall). An **Agent vs. human** split shows what to delegate. |
| **Useful, shareable guidance** | Stable `/guide/[slug]` share links, backed by Redis so they work across instances. **Copy share link**, **Copy as Markdown** (pastes cleanly into Slack and Notion), copyable artifacts (Slack manifest, scope lists). The page is scannable, with telemetry tucked into one collapsed drawer. The 100-app directory and autocomplete reach any app. |
| **Sound judgment about evidence** | Four-level confidence taxonomy on every metric, step, blocker and artifact, always with text and an icon, never color alone. Sources are cited by id. The LLM never writes source URLs: they come only from resolved grounding metadata. Every URL gets a live HTTP check (public / login wall / bot-protected / broken). Uncertain items go in **Could not verify** rather than being guessed, and managed auth is shown as `unknown` when it can't be confirmed. Where curated research contradicted a widely repeated claim, the guide says so openly (Xero's 25-org cap, see below). |
| **Thoughtful use of agents** | Only two of the four stages use an LLM. Search grounding and JSON mode are split across separate calls because Gemini can't combine them. HTTP probes and verification are deterministic. Discovery documents are treated as ground truth. Zod validation runs with deterministic repairs plus one LLM repair retry. Accuracy is measured on `/audit` with rule-based comparisons rather than an LLM judge. Caching and rate limits keep cost bounded. |

---

## Featured live guide (Notion) and the Gmail agent run

The five curated guides (GitHub, Slack, Gmail, Xero, X) are hand-verified, fixed data and make no AI calls. Two pages show the agent:

- **Notion** (home page, featured): a guide the agent built on the live site on 2026-12-09, after the search fix: 16 sources found, 8 kept, 3 from developers.notion.com, and 6 of 6 steps cited. It's pinned in `data/featured/notion.json` so the card survives the 7-day live cache; a newer live Notion guide replaces it when one exists.
- **Gmail agent run** (`/live/gmail`, "Agent run" in the header): Gmail also has a hand-verified guide, so this is where the agent is checked against ground truth, with every stage of a recorded run shown. It's the most-used toolkit and the hardest setup (restricted scopes, CASA).

- `runPipeline({ onTrace })` captures what each stage saw: search queries, grounding counts, a brief excerpt, probed domains and discovery URL, the Composio toolkit lookup, sources offered vs. kept, and every link check. Types: `RunTrace` / `ShowcaseRun` in `lib/types.ts`.
- `data/showcase/gmail.json` is the committed recording, so the page works with no key and no quota. `npx tsx scripts/record-showcase.ts` records a fresh run; `--from-audit` rebuilds it from `data/audit-live/gmail.json` with no Gemini calls (the current file was rebuilt this way, so search query text isn't included).
- **Re-run live** posts `{ query: "Gmail", force: true, showcase: true }` to `/api/generate`. That skips the curated cache for Gmail only, streams the four stages, and saves the result as the latest showcase run (`showcase:gmail` in Upstash, or in memory) only if it is at least as well sourced as the run visitors see now (`saveLatestRunIfNotWorse`: official-docs steps with a citation, then official sources). Search results vary between runs, so a weaker run is shown only to the person who started it, with a note. It never overwrites the curated guide. If the run fails (for example the daily quota), the page says so and keeps showing the recording.
- The page ends with the audit's comparison against the hand-verified Gmail guide (2 of 7 fields match), which is the case for curating the other four.

**Sample walkthrough** (`/walkthrough`, the button at the top right of every page): seven steps through one guide being built (search, research, probe, structure, verify, the answer, the audit), using the recorded Gmail run as fixed sample data. It makes no AI calls. Use Back/Next or the arrow keys.

Design: Godly "arion" (dark, flat, monochrome, square cards, pill controls, Inter / Inter Display). Tokens are in `app/globals.css`; color is used only for meaning (ok / warn / danger).

## Key product and engineering decisions

1. **Triage before instructions.** The developer's real question is "do I need this now, how long, what blocks me, what do I do first". Those answers sit above the step list.
2. **Two tracks: five hand-checked guides for the messy cases, a live agent for the rest.** The curated guides (GitHub, Slack, Gmail, Xero, X) each cover a different way launches stall and make no AI calls. The directory lists 100 apps but invents nothing for the 95 uncurated ones: no difficulty, no managed-auth status. Clicking one runs the agent, and its result is cached for 7 days.
3. **The model can't fabricate citations.** Stage 3 only sees numbered sources from Stage 1's grounding metadata, with Google's redirect URLs resolved to real destinations. Source ids that don't exist are stripped, and the claim drops to `unverified`.
4. **Deterministic where possible.** Composio's migration warning and redirect-URI note are fixed text taken from Composio's docs, not generated. Probe and verify stages are plain HTTP. Managed-auth status comes from fetching `docs.composio.dev/toolkits/<slug>.md` and reading its "Composio-managed OAuth available?" line. That page is pinned as a source and logged as `tested_live`, and it overrides whatever the model said. Sources no field cites are pruned and the remaining ids renumbered.
5. **Curated guides are read-only ground truth.** The store never lets a live run overwrite a curated slug, so a forced audit can't corrupt the reference.
6. **Collapsed telemetry.** Agent timings, probed domains and HTTP statuses live in one "How this was verified" drawer, so the page reads like documentation rather than an eval log.
7. **Field notes from real setups.** No headless-browser screenshots of login walls. `field_notes` holds real manual setup attempts ("docs say" vs. "reality"). GitHub has six, from a setup done on 2026-12-09: an OAuth App registered on GitHub, a Composio auth config with our own credentials, and a test account connected (Active on the first try).
8. **The agent stops at the login wall.** It researches, probes discovery documents, checks every link and prepares each step (scopes, form values, PKCE values), but it never signs in to a provider portal. Logins, 2FA, org-owner approval and client secrets stay with a human. That is deliberate: automating those means handling the developer's credentials and secrets, and the steps differ per account and org. The guide's **Agent vs. human** split shows where the line falls for each app.
9. **`cacheComponents` is off.** Next 16 enables it by default, but it forbids the `runtime = "nodejs"` export the API route needs. Pages that read Redis use `force-dynamic`.

## Evidence methodology

| Badge | Meaning | How it's assigned |
|---|---|---|
| Tested live | Observed by a live HTTP request | Discovery documents and Composio's toolkit page fetched in Stage 2; URL reachability in Stage 4 |
| Official docs | Stated in provider or Composio docs | Curated: read by hand. Live: the claim cites a valid grounding source id whose source is classified `official` (the provider's own domain) or, for claims about Composio, `composio` (`evidenceFor` in `lib/structure.ts`) |
| Community | Blogs, forums, Q&A | Live: the claim's only valid sources are classified `community`; it is capped here even if the model said otherwise |
| Unverified | Couldn't confirm | `NOT FOUND` in the brief, or any claim without a valid source id |

Source types come from the URL, not the model: the provider's registrable domain is `official`, `composio.dev` is `composio`, everything else is `community`. The model doesn't tag facts itself; since 2026-12-09 each sentence of the brief carries the ids of the search results that back it (see Limitations).

URL statuses: **Public** (2xx, not a soft 404), **Login wall** (a redirect that introduces a sign-in page, or 401/402), **Bot protected** (403/429 or a Cloudflare/captcha page), **Broken** (404/410/5xx, soft 404, or timeout). Redirects are followed manually (up to 3 hops), so a docs path like `/api/auth/scopes` isn't mistaken for a login wall.

Curated guides were researched on 2026-12-08 from official provider docs and Composio's toolkit pages. Each one lists its unconfirmed claims under **Could not verify**. Notable findings:
- **Xero:** the "25 organisations for uncertified apps" cap, often cited in older blog posts and LLM answers, isn't in Xero's current docs. Xero now caps connections by plan: Starter is free with 5 connections, Core is A$35 for 50, and Plus is A$245 for 1,000 and requires certification. The guide uses the current plan caps.
- **X:** pay-per-usage with credits is confirmed ("no subscriptions"). The docs don't state when it changed or that the free tier is closed. Composio removed its managed X credentials in February 2026.
- **GitHub:** OAuth Apps registered from Jan 5, 2027 only support expiring user tokens. A real setup on 2026-12-09 found: expiring tokens are already ticked by default; only 2 fields are marked required (the callback is now a "Redirect URIs" list); Composio's form uses the v1 redirect URI and preselects 7 scopes; and the consent screen shows your own app name. See the field notes on `/guide/github`.

## Accuracy audit

See **[/audit](/audit)**. `scripts/audit.ts` runs the live pipeline on all five curated apps, using the same input a user would type, and compares seven fields: managed auth, difficulty, approval wait, cost/tier gate, key caps, main blocker, portal reachability. Each is scored `match / partial / mismatch / live_unverified`, with the rule that decided it shown next to the result.
Agreement = (match + 0.5 × partial) / all fields, where `live_unverified` counts as disagreement.

**Status (2026-12-08), provisional:** only Gmail has run so far. It scores **43%** (2 match, 2 partial, 3 mismatch). The live guide got managed auth and difficulty right, but missed CASA, the 100-user cap and the 7-day Testing token expiry. Those are exactly the facts that justify curation. That Gmail run predates the 9 Dec prompt fix (see Limitations); Notion runs on the live site verified the fix (0 → 16 sources, 6 of 6 steps cited), and Gmail's post-fix re-score is queued next (a 9 Dec re-run timed out). GitHub, Slack, Xero and X hit the free-tier daily quota. Run `npx tsx scripts/audit.ts github slack xero x` after the reset; Gmail's row is kept. Sanity checks on the rules: curated vs. itself scores 100%, and a deliberately wrong pairing (GitHub vs. X) scores 7%.

**Live runs outside the audit (free key):** Linear took 18.4s. Managed auth came out "yes" via the Composio lookup, and the OpenID discovery document at api.linear.app was found. Calendly took 26.9s after a forced-search retry, with an OpenID discovery document using S256. Gusto came out as managed auth "no" (BYO), with production gated by security review.

## Limitations

- Bot-protected portals can't be verified automatically, and are labelled as such.
- No logged-in automation. Post-login UI steps rely on official docs and manual field notes.
- Pricing and review queues change often. Every guide shows its verification date, and live guides are cached for 7 days.
- Search grounding costs money on Gemini 3+. The free key uses `gemini-2.5-flash-lite` for research, which is capped at 20 requests per model per day. A 15-per-hour-per-IP limit and 7-day caching bound usage.
- Prompt wording decides whether search returns sources. With the research rules sent as a `systemInstruction`, or with a rule asking Gemini to tag each fact `[OFFICIAL]`/`[COMMUNITY]` itself, `gemini-2.5-flash-lite` ran its searches but returned 0 grounding chunks (checked 2026-12-09; the same prompt without them grounded 12–20). The rules are now short and in the prompt, and evidence labels come from source types instead.
- Each sentence of the brief carries the ids of the search results that back it (`citeBrief`, from Gemini's grounding supports), so Stage 3 cites real sources rather than guessing which source a fact came from.
- If an answer still comes back ungrounded, Stage 1 tries twice more (insisting on search, then a narrow search-only prompt). If all three are ungrounded, provider claims are `unverified`; the provider's discovery document, when found, is still pinned as an official source.
- Evidence rule (`evidenceFor` in `lib/structure.ts`, tested in `tests/`): Composio's toolkit page only supports claims about Composio, `official_docs` needs an official or relevant Composio source, and community-only support is capped at `community`.
- Live guides are only as good as what search surfaces. The audit measures this, but on only five apps.
- The audit's text comparisons use token and regex rules. They're transparent but blunt, so read the per-row method and add notes.
