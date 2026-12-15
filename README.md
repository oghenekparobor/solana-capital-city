# Capital City

**Watch Solana's capital move.**

Capital City is a 3D city where each Solana narrative is a district. Building height is market cap and window glow is trading volume. The streets are live: every DEX trade on a tracked token becomes a resident or vehicle walking between Exchange Square and that token's building, green for buying and red for selling, and wallets that sell one narrative to buy another cross the city in yellow. Daily, the headline reports where **share of market cap moved** in the last 24 hours. A trader sees narrative rotation in seconds, without reading a table.

Built for the CoinGecko x Superteam Earn hackathon (Long Tail: Analytics, Data & Media). All work dates from 7 December 2026 onward.

![Capital City](docs/screenshot-city.jpg)

## What you see

0. **An operations console around the city**, modelled on a live port-terminal dashboard: a top bar with six views (Overview, Districts, Projects, Wallets, Gates, Slum), search (⌘K), a live UTC clock, a map tool rail (labels, day/night, movers, full screen, share, zoom, rotate, home), and a timeline with the last 24 hours' biggest trades and rotations as markers (press play for the 7- or 30-day replay).
   - **Overview:** KPI cards (DEX volume, net-buying leader, wallets rotating, stablecoins at Exchange Square), alerts (whale trades, rotations, launchpad graduations) and a **flow plan**: each district's net buying or selling, hour by hour, for the last 24 hours.
   - **Districts:** every narrative with its share of the city, token logos and live net flow; pick one for its card.
   - **Projects:** tokens moving now, landmarks, or all, with buying or selling pills; pick one to fly to its building.
   - **Wallets:** a live trade table; pick a trade to follow that wallet's trip through the city, step by step.
   - **Gates:** where money enters (stablecoin supply at the bridges), waits (Exchange Square), and moves (rotation corridors), plus launchpads and the city's sights.
1. **Six districts on the "Wallet City" island.** The city is a 6 x 6 street grid split by a river. DeFi Docks, Stake Hill and AI Row form the downtown east of the river, around Exchange Square; Launchpad Alley, Meme Town and DePIN Yards line the west bank. Each district is one block: its **8 largest Solana tokens** (which drive shares and the headline) stand on the block's lots as shops and skyscrapers, height from market cap, around a small plaza. Smaller tokens have no building; their trades arrive at the block's kerb.
2. **Live movers.** Each DEX trade on a tracked pool is a mover: a resident under $1,000, a car up to $25,000, a truck above. Buys travel from Exchange Square to the building, sells travel back, along real streets: residents on the pavements, vehicles in the right-hand lane, stopping at red lights and queueing behind each other. The resident's look comes from the wallet's **home district** (where it holds the most value). Rotations (a wallet selling in one district and buying in another within 10 minutes) are yellow taxis driving between districts. Buildings pulse when money arrives, and a ring at each landmark's base shows its 5-minute net flow.
3. **Flow windows: Now, Today, This week.** Districts are tinted by net buying or selling, a ribbon runs along each district's road to Exchange Square, arcs show the top three rotation pairs, and the flow board lists net flow per district, the top rotations, the city gates (USDC and USDT supply entering or leaving) and the stablecoins held at Exchange Square (the gold core in the glass base of Exchange Tower, the skyscraper at the centre of the city, which fills with the stablecoin share of the city's value). Each city gate on the river bridges has a USDC tower and a USDT tower, a sign with live supply, and a beacon: green while stablecoins enter, red while they leave.
4. **A map you can move around:** drag to pan, scroll wheel to zoom (on a trackpad: two-finger swipe to pan, pinch to zoom), right-drag (or Shift-drag, or Q/E, or the ⟲ ⟳ buttons) to rotate and tilt, ⌂ to reset. Two-lane roads with crosswalks and working traffic lights, blocks of houses and shops, a pond, a lake crossed by an arched bridge, and a river whose two arched bridges are the city gates. Numbered pins mark the sights; the map index flies to each.
5. **Three zoom levels:** City (district signs), District (landmark signs, +N more), Street (each mover's wallet and amount). Click a mover for its wallet card and Follow it; click a building for its project card; search to fly to any project.
6. **The daily headline**, written from share shift, for example *"Money left Meme Town for AI Row: -1.8 pts, +1.5 pts."*, and **a timelapse** that replays the last 7 or 30 days.
7. **Wallet residency** and **the daily call** signed on Solana, with streaks on the leaderboard.
8. **The Slum**, an island behind the city at the end of a long causeway with a toll gate. It houses Solana projects that collapsed, picked by fixed, published rules over CoinGecko data, and every building shows its number:
   - **Fallen:** price 90% or more below its all-time high (`/coins/markets` `ath_change_percentage`); it leaves above -85%. Condition follows the fall: cracked house (90–97%), container shack (97–99.5%), ruin (over 99.5%).
   - **Ghost:** under $1,000 traded in 24h and under $10,000 of onchain liquidity (onchain token pools).
   - **Holders** loitering outside are the token's top wallets (onchain `top_holders`); a **patrol car** parks outside tokens with a GeckoTerminal trust score (`gt_score`) under 30; the **graveyard** names delisted Solana coins (`/coins/list?status=inactive`).
   - **Toll gate:** causeway traffic follows the residents' 24h buys (driving in) and sells (driving out). A project crossing the threshold drives through the gate: an eviction truck carries a former city token in, a car drives a recovered one back.
   - City landmarks (the top 8 of each district) keep their towers, and staked SOL and tokenized stocks are left out because they track an outside price. The 36 biggest collapses by former peak value stand as buildings; the panel counts the rest.

You can also download a PNG share card or a video clip of the replay.

## The live layer: DEX flow

The relay (`npm run relay`, [`lib/live/relay.ts`](lib/live/relay.ts)) is one long-running process. It holds the CoinGecko WebSocket, stores every trade in Postgres, links rotations, resolves wallet homes and pushes events to browsers through Postgres `NOTIFY` and a Server-Sent Events route (`/api/stream`). The browser never sees an API key.

* **Trades:** CoinGecko WebSocket channel `OnchainTrade` (G2) for the main pool of every landmark. Each message is one swap with its wallet, side, USD value and signature. Trades in the same pool and direction within 2 seconds are drawn as one mover. At most 120 movers are on screen; the smallest are dropped first and counted as "+N more".
* **Net flow** is buy volume minus sell volume in USD, per token and per district. "Now" is the last 5 minutes on the stream (15 minutes when polling). The live layer says "net buying" and "net selling", never "funds flowed".
* **Rotations:** a wallet's sell in district A and buy in district B in the same transaction, or within 10 minutes (each trade is used once). Large trades are also parsed with Helius, which catches swaps that route through other tokens.
* **Home district:** the district where the wallet holds the most value among tracked tokens (falling back to where it trades most), cached for an hour.
* **City gates:** total USDC and USDT supply on Solana, read every 5 minutes; the change over the window is shown as entering or leaving.
* **Credit budget:** the relay reads `/key` every hour. Past 15% of the daily stream budget it drops the price and pool-stats channels (most of the messages) and streams trades only; past 80% it keeps only the top three landmark pools per district; past 95% it pauses until midnight UTC. Usage survives restarts, and a database lease keeps a second relay from streaming at the same time. Without a paid key it polls GeckoTerminal's public trades endpoint instead, so the layer still works, with more lag.
* **Launches:** `OnchainNewToken` (G4) `launchpad_graduated` events launch the Launchpad Alley rocket.

**Limits.** Only each landmark's main pool is watched, so this is a sample of DEX flow, not all of it. Wallet homes reflect tracked tokens only. Rotation linking is a heuristic.

## The method: rotation as share shift

Rotation is measured as the change in each district's **share** of the city's total market cap, not as raw price change:

```
share_d(t) = C_d(t) / Σ_k C_k(t)
shift_d(t) = share_d(t) − share_d(t − 24h)        (percentage points)
```

* On a day when every token rises together, shares stay flat and the crowd stays home. A unit test checks this.
* Districts with a negative shift are sources and districts with a positive shift are destinations. Walkers are assigned from the largest source to the largest destination first, at one walker per 0.1 points, capped at 80 on screen.
* If no district moves more than 0.3 points, the headline reads "No rotation today."
* The shift uses only tokens that have data at both ends of the 24 hours, so a gap in the data does not show up as a shift.

**Limits, stated plainly.** Share shift is a proxy for rotation. It shows that share of market cap moved between narratives. It does **not** trace funds from one token to another, and the app never says "funds flowed". Market cap also moves with supply changes such as unlocks and burns, not only with price. Shares use the 48 landmark tokens, not every Solana token; the long tail is drawn but never counted.

The logic is pure TypeScript in [`lib/rotation`](lib/rotation/index.ts) with unit tests (`npm test`). The server and the in-browser timelapse use the same code.

### Which tokens

* **The Solana set:** CoinGecko's `solana-ecosystem` category, kept only where CoinGecko lists Solana as the coin's **first platform**. Without that filter, multichain tokens such as LINK and AAVE end up in the city because they have a bridged Solana address. One override: Render (`render-token`), whose network moved to Solana.
* **Exclusions:** SOL, stablecoins, wrapped and bridged tokens, yield-bearing stablecoins and tokenized gold are not buildings, because they would dwarf every district. The seed also drops dollar-pegged yield products that no category catches: anything priced between $0.97 and $1.20 that moved less than 0.5% in 24 hours. A few more are excluded by hand, with the reasons given in [`lib/districts.ts`](lib/districts.ts), such as the JLP liquidity basket.
* **Membership:** a token belongs to one district, decided by the order Meme, AI, DeFi, DePIN, Staking, Launchpad. One exception: liquid staking tokens always live on Stake Hill, because CoinGecko also tags some of them DeFi.
* **Thin districts:** a narrative with fewer than five Solana tokens is replaced, by Gaming first and then RWA. The seed does this automatically.

| District | CoinGecko category | Kit | Tint |
| --- | --- | --- | --- |
| Meme Town | `meme-token` | Suburban | yellow |
| AI Row | `artificial-intelligence` + `ai-agents` | Commercial | purple |
| DeFi Docks | `decentralized-finance-defi` | Commercial | blue |
| DePIN Yards | `depin` | Industrial | orange |
| Stake Hill | `liquid-staking-tokens` | Commercial | green |
| Launchpad Alley | `pump-fun` (Pump.fun Ecosystem); on a paid key, also GeckoTerminal `pump-fun` pools | Suburban + construction props | pink |

## How CoinGecko API is used

CoinGecko supplies every market number in the city. The key stays on the server: the browser only calls this app's own `/api/*` routes, and the routes serve stored snapshots. The live demo therefore does not depend on a judge's key or on API uptime.

| Endpoint | When | What it drives |
| --- | --- | --- |
| `/coins/categories/list` | seed, `npm run check` | Confirms every district's category ID exists |
| `/coins/list?include_platform=true` | seed | One call that gives every coin's platforms. It tests whether a coin is Solana-native and supplies each token's **Solana mint** for wallet matching |
| `/coins/markets?category=solana-ecosystem` | seed | The pool every district draws from (paged at 250 a page) |
| `/coins/markets?category=<narrative>` | seed | Narrative lists, intersected with the Solana set by coin ID |
| `/coins/markets?category=stablecoins` (and wrapped, bridged, and others) | seed | Exclusions |
| `/onchain/categories/pump-fun/pools?include=base_token` | seed, paid key only | Adds pump.fun tokens that carry a CoinGecko coin ID to Launchpad Alley |
| `/coins/{id}/market_chart?days=30` | backfill (48 calls) | Hourly market cap, volume and price, used by the timelapse, the 30-day share lines and the daily headlines |
| `/coins/markets?ids=<all 48>` | every 15 minutes | One call that refreshes cap, volume, price and 24h change for the whole city |
| `/onchain/simple/networks/solana/token_price/{mints}` | wallet connect, keyed plans | Values the wallet's untracked tokens, so "Outskirts" can show a dollar figure |
| `/key` | `npm run check`, relay hourly | Rate limit, usage and the relay's credit budget |
| WebSocket `OnchainTrade` (G2) | relay | Every swap on each landmark's main pool: wallet, side, USD, signature |
| WebSocket `CGSimplePrice` (C1) | relay | Live price and market cap; buildings grow and shrink between refreshes |
| WebSocket `OnchainPoolStats` (G5) | relay | Buy and sell volume per pool over 5 minutes and 1 hour: the rings at each landmark's base |
| WebSocket `OnchainNewToken` (G4, `launchpad_graduated`) | relay | Launchpad graduations launch the rocket |
| `/onchain/networks/solana/tokens/{mint}/pools` | `npm run pools` | Each token's main pool (highest 24h volume where it is the base token) |
| `/onchain/networks/solana/pools/{pool}/trades` | relay without a key (GeckoTerminal) | Trade polling fallback |
| `/onchain/networks/solana/new_pools` | relay, every 5 minutes | New Solana pools per hour |
| `/coins/{id}` | project card, cached 1 h | Description and links |
| `/search/trending` | relay, every 10 minutes | Spotlights on trending landmarks |
| `/global` | relay, every 10 minutes | Market-wide 24h change |

The client ([`lib/coingecko/client.ts`](lib/coingecko/client.ts)) sends the key in the `x-cg-pro-api-key` header (or `x-cg-demo-api-key` for a Demo key). It throttles to the plan's rate, retries on 429 and 5xx with backoff, and logs a running call count. With no key at all it falls back to the public API at about 9 calls a minute, so the setup still works, only slower.

Attribution: "Data provided by CoinGecko" links to coingecko.com in the app footer, the About overlay, every exported image and clip, and this README.

## How Solana is used

* **Wallet connect:** Solana Wallet Adapter with Wallet Standard detection (Phantom, Solflare, Backpack and others).
* **Wallet residency:** on connect, the server reads every SPL and Token-2022 balance with `getTokenAccountsByOwner` through Helius RPC. It matches the mints against the 48 tracked tokens and values each holding with the latest CoinGecko price. The home district is the district with the largest share of the value. Everything else is grouped as "Outskirts". This step is read-only and never asks the wallet to sign. CoinGecko's wallet-balances endpoint does not support Solana, which is why Helius is used here.
* **The daily call is signed onchain:** the wallet sends a **Memo program** transaction whose memo reads `capital-city:call:<date>:<district>`. `POST /api/call` fetches the transaction and checks that it succeeded, that the connected wallet signed it, that the memo text matches exactly, and that it landed before the 00:00 UTC cut-off. Only then does it store the call. A signature cannot be reused.
* **Fallback:** a free signed message (ed25519, checked on the server with tweetnacl) carrying the same text, for wallets with no SOL for the fee.
* **No key in the browser:** the browser builds the transaction through `/api/rpc`, a narrow proxy that allows a fixed list of JSON-RPC methods, so the Helius key never leaves the server.
* **Rotation tracing:** the Helius parsed-transaction API (`/v0/transactions`) reads the token transfers of large swaps to link sells and buys inside one transaction.
* **City gates:** `getTokenSupply` for the USDC and USDT mints.
* **Settlement:** after 00:00 UTC the daily job compares the 00:00 snapshots, writes `district_daily` with that day's shares, shifts and headline, and settles every call. A correct call adds one to the streak. A wrong call or a missed day resets it.

## Run it yourself

Requirements: Node 20+ and Postgres 14+.

```bash
git clone <this repo> capital-city && cd capital-city
npm install
cp .env.example .env        # then fill in the values below
createdb capital_city       # or `docker compose up -d` (see docker-compose.yml)
npm run setup               # migrate + seed + 30-day backfill + find pools
npm run dev                 # http://localhost:3000
npm run relay               # in a second terminal: the live trade stream
```

`.env`:

| Variable | Needed | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | e.g. `postgres://localhost:5432/capital_city` |
| `COINGECKO_API_KEY` | recommended | Analyst/paid key (`COINGECKO_API_KEY_TYPE=pro`) or Demo key (`=demo`). Empty means the keyless public API. |
| `HELIUS_API_KEY` | recommended | Empty means the public Solana RPC, which rate-limits heavily |
| `NEXT_PUBLIC_SITE_URL` | for deploys | Public address, used for canonical links, the sitemap, share previews, share cards and clips. Read at build time |
| `GOOGLE_SITE_VERIFICATION` | no | Search Console verification code, added as a meta tag at build time |
| `CRON_SECRET` | for the cron check | Protects `/api/relay/ensure` |
| `STREAM_DAILY_CREDITS` | no | Fixed daily credit budget for the stream, instead of remaining credits / days left |
| `RELAY_MODE` | optional | `poll` forces REST polling even with a paid key |

How long `npm run setup` takes: about 1 minute with an Analyst key and about 15 minutes with no key, because of the public rate limit.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run check` | The day-one checks: `/key`, category IDs, Solana mints under `platforms`, onchain pump.fun pools, Solana RPC |
| `npm run seed` | Picks the districts and their top eight tokens, and stores mints and a first snapshot |
| `npm run backfill` | Gets 30 days of hourly history per token, flags any gaps, and writes the daily headlines |
| `npm run refresh` | The 15-minute job: one `/coins/markets` call for all tracked IDs. If the call fails, nothing is written. |
| `npm run settle` | The daily job after 00:00 UTC: `district_daily`, then call settlement and streaks |
| `npm run pools` | Finds each token's main Solana pool (run by setup; rerun after a reseed) |
| `npm run relay` | The live layer: WebSocket stream, rotation linking, wallet homes, gates, pushes to browsers |
| `npm run worker` | A long-running scheduler that runs refresh every 15 minutes, the slum every 6 hours and settle daily, for hosts without cron |
| `npm run slum` | Rebuild the Slum from CoinGecko and record toll-gate crossings since the last run |
| `npm test` | Unit tests for share, shift, crowd routing, the headline and tiers |

### Deploy (Railway or any host with Postgres)

1. Create a Postgres database and a web service from this repo. Set the variables above.
2. Build with `npm run build` and start with `npm start`.
3. Run `npm run setup` once against the production database.
4. Run `npm run relay` as a second long-running service (it needs the same database).
5. Keep the relay up: set `CRON_SECRET` on the web service and call this every minute or two. It starts the relay inside the web service if it is down, and restarts it if it is stuck:
   `curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<your-site>/api/relay/ensure`
6. Schedule the jobs. Either use cron: `*/15 * * * * npm run refresh` and `5 0 * * * npm run settle`. Or run a second service with `npm run worker`.

## API

| Route | Returns |
| --- | --- |
| `GET /api/city` | Districts, buildings, current shares, shifts, crowd routes and the headline |
| `GET /api/history?days=1\|7\|30` | Hourly market cap and volume per token, plus one leading day for the first shift, and the daily headlines |
| `GET /api/wallet/{address}` | The residency split for a wallet |
| `GET /api/player/{address}` | Streak, accuracy and tomorrow's call |
| `POST /api/call` | Records a call after verifying the memo transaction or the signed message |
| `GET /api/leaderboard` | Top players by current streak, then by correct calls |
| `GET /api/stream` | Server-Sent Events: trades, rotations, pulses, prices, launches, relay status |
| `GET /api/relay/ensure` | For cron (bearer `CRON_SECRET`): starts the relay if it is down, restarts it if it is stuck |
| `GET /api/flows?window=now\|day\|week` | Net flow per district and token, top rotations, gates, reserve, headline |
| `GET /api/flows/hourly` | Net flow per district for each of the last 24 hours, plus the day's biggest trades and rotations |
| `GET /api/trades/recent` | Trades from the last few minutes, so the streets are busy on first load |
| `GET /api/trades/replay?from=&to=` | Recorded trades and rotations per hour (sampled), for the replay |
| `GET /api/slum` | The Slum: rules, residents shown, counts, graves and the last week's toll-gate crossings |
| `GET /api/token/{id}` | The project card: market data, net flow 5 min and 1 h, recent trades |

## Repository layout

```
app/            page, leaderboard and API routes
scene/          the three.js city: layout and routing, buildings, movers, flow layer, camera, labels
components/     overlays: headline bar, district panel, timelapse, call modal, residency card
lib/coingecko/  typed client, seed, backfill and refresh
lib/rotation/   share, shift, crowd routing and headline (pure, unit-tested)
lib/live/       relay, SSE hub, flow windows, and the pure trade logic (batching, rotation linking, unit-tested)
lib/solana/     RPC, wallet holdings, memo and message verification
public/models/  Kenney CC0 glTF kits
scripts/        seed, backfill, refresh, settle, worker, checks
```

## Credits

* Market data: [Data provided by CoinGecko](https://www.coingecko.com/en/api).
* Solana RPC: [Helius](https://www.helius.dev).
* 3D models: [Kenney](https://kenney.nl) City Kit (Commercial, Industrial, Suburban, Roads), Car Kit and Mini Characters, and [KayKit](https://kaylousberg.com) City Builder Bits (houses, street lamps, traffic lights, benches), all CC0; cars from the Rgsdev Free Low Poly Vehicles Pack (CC0) and boats from the PolyPack boats set, converted to GLB with `node scripts/fbx2glb.mjs <out-dir> <files.fbx>`. The city layout follows the "Wallet City" design. The licences are in `public/models/`.
* Stack: Next.js, React Three Fiber and drei, Tailwind CSS, Postgres, Solana Wallet Adapter and web3.js.
