// npm run slum: rebuild the Slum from CoinGecko (fallen and quiet Solana projects, delisted coins).
import "./env";
import { buildSlum } from "../lib/slum";

buildSlum()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
