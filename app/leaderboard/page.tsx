import LeaderboardView from "@/components/LeaderboardView";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata(
  "/leaderboard",
  "Leaderboard · Capital City",
  "Who reads Solana narrative rotation best? Wallets make one onchain call a day on which district gains the most share, ranked by streak and correct calls.",
);

export default function LeaderboardPage() {
  return <LeaderboardView />;
}
