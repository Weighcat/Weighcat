<a href="https://weighcat.xyz"><img src=".github/assets/banner.jpg" alt="Weighcat. Your dollar buys more shares somewhere. Tokenized stocks, compared per share." width="100%"></a>

<p align="center">
  <a href="https://weighcat.xyz"><img src="https://img.shields.io/badge/website-weighcat.xyz-A85307?style=flat-square" alt="Website: weighcat.xyz"></a>
  <a href="https://x.com/Weighcat_"><img src="https://img.shields.io/badge/follow-@Weighcat__-2B1A17?style=flat-square&logo=x" alt="Follow @Weighcat_ on X"></a>
  <a href="https://github.com/Weighcat/Weighcat/actions/workflows/tests.yml"><img src="https://github.com/Weighcat/Weighcat/actions/workflows/tests.yml/badge.svg" alt="Test status"></a>
  <img src="https://img.shields.io/badge/node-22.13%2B-0F5596?style=flat-square" alt="Node.js 22.13 or later">
  <img src="https://img.shields.io/badge/dependencies-0-0F5596?style=flat-square" alt="No dependencies">
</p>

<p align="center">
  <b><a href="https://weighcat.xyz">Compare a stock</a></b> &nbsp;|&nbsp;
  <a href="https://weighcat.xyz/markets.html">Markets</a> &nbsp;|&nbsp;
  <a href="https://weighcat.xyz/docs.html">Docs</a> &nbsp;|&nbsp;
  <a href="#run-it-yourself">Run it yourself</a>
</p>

## Same stock. Different issuers. One gets you more.

<img src=".github/assets/scale.webp" alt="The Weighcat cat wakes up on its scale as coins land on both pans, and one side wins" width="340" align="right">

Several issuers sell a token for the same stock. The token prices look alike, but one token can stand for more or less than one share, so you can't compare them directly.

Weighcat turns every token price into **the cost of one real share**, then shows which issuer gets you the most for your money.

- **Fair:** every issuer is compared per share, and gold per ounce.
- **Traceable:** each value says where it came from and when it was last confirmed.
- **Careful:** a quote that is paused, old, far from the market or unconfirmed is listed with the reason, never ranked.
- **Read-only:** no wallet, no trading, no sign-up.

<br clear="right">

## See it

<a href="https://weighcat.xyz"><img src=".github/assets/home.png" alt="Weighcat home page: type a stock and an amount to see which issuer gets you the most shares" width="100%"></a>

<table>
  <tr>
    <td width="50%"><img src=".github/assets/compare.png" alt="Table comparing three issuers of the Apple token by shares per token, price per share, volume and shares you get"></td>
    <td width="50%"><img src=".github/assets/markets.png" alt="Markets page with a searchable list of assets and a price chart per issuer"></td>
  </tr>
  <tr>
    <td align="center">Every issuer, side by side</td>
    <td align="center">Every asset, with price history</td>
  </tr>
</table>

## How it works

```mermaid
flowchart LR
  A[Token prices<br>CoinGecko] --> C
  B[Shares per token<br>from each issuer] --> C
  C[Price per share] --> D{Can it be<br>trusted?}
  D -- yes --> E[Ranked]
  D -- no --> F[Listed with<br>the reason]
  classDef plain fill:#FAF5EF,stroke:#D9C9B8,color:#2B1A17
  classDef key fill:#E8842A,stroke:#A85307,color:#2B1A17
  classDef good fill:#0F5596,stroke:#0F5596,color:#FFFFFF
  class A,B,D,F plain
  class C key
  class E good
```

| Issuer | Compared by | Shares per token come from |
|---|---|---|
| Robinhood | Share | Token contracts on Robinhood Chain |
| Ondo | Share | Ondo's oracles on Ethereum and BNB Chain, or its token on Solana |
| xStocks | Share | The public xStocks API |
| Paxos Gold, Tether Gold | Ounce | One token is one ounce |

Prices refresh every 5 minutes, or about every 15 seconds for a stock someone is viewing, and shares per token every hour.

## Use the data

No key needed.

```bash
curl "https://weighcat.xyz/api/compare?ticker=AAPL&amount=1000"
```

<details>
<summary>Example answer (trimmed, values are illustrative)</summary>

```json
{
  "ticker": "AAPL",
  "amount": 1000,
  "leadPercent": 0.32,
  "quotes": [
    {
      "issuer": "ondo",
      "pricePerShare": 339.86,
      "sharesPerToken": 1.0039,
      "sharesSource": "Ondo oracle on BNB Chain",
      "shares": 2.9424
    },
    {
      "issuer": "robinhood",
      "pricePerShare": 340.94,
      "sharesPerToken": 1.0011,
      "sharesSource": "Token contract on Robinhood Chain",
      "shares": 2.9331
    }
  ]
}
```

</details>

| Request | Returns |
|---|---|
| `GET /api/assets` | Every asset, its issuers and the lowest price per share |
| `GET /api/compare?ticker=AAPL&amount=1000` | Issuers ranked for an amount |
| `GET /api/candles?ticker=AAPL&issuer=ondo&minutes=15` | Live candles of one issuer, in steps of 5, 15, 60 or 240 minutes |
| `GET /api/history?ticker=AAPL&days=7` | Recorded price per share, up to 90 days |
| `GET /api/actions?ticker=AAPL` | Splits and other changes to shares per token |
| `GET /api/status` | Whether prices are loaded, and any source errors |

### Ask from an AI assistant

Weighcat is also an MCP server, with four read-only tools: `search_assets`, `compare_issuers`, `price_history` and `corporate_actions`.

```json
{
  "mcpServers": {
    "weighcat": { "type": "http", "url": "https://weighcat.xyz/mcp" }
  }
}
```

## Run it yourself

You need Node.js 22.13 or later. There is nothing to install.

```bash
git clone https://github.com/Weighcat/Weighcat.git
cd Weighcat/backend
npm start
```

Open http://localhost:4173. The first prices take a minute or two to arrive. Run the tests with `npm test`.

<details>
<summary>Settings</summary>

All are optional environment variables.

| Name | What it does |
|---|---|
| `HOST`, `PORT` | Where the server listens |
| `DATA_DIR` | Where the database and admin files are kept |
| `COINGECKO_API_KEY` | A CoinGecko Demo key, for a higher rate limit |
| `TRUST_PROXY` | Set to `1` only when the server runs behind your own reverse proxy |

On first start the server creates a random password for `/admin` and saves it in `ADMIN-PASSWORD.txt` in the data folder. Keep that file private. To make a new password, run `node server.js --reset-admin`.

</details>

<details>
<summary>Folders</summary>

```
backend/   server, price collection, API, MCP and tests
situs/     the website, plain HTML, CSS and JavaScript
```

</details>

## Good to know

Prices are market prices, not quotes you can execute. Fees and slippage are not included. This is information, not investment advice. Weighcat is not affiliated with any issuer. Names and logos belong to their owners.
