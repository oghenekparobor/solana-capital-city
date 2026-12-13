import type { Metadata } from "next";
import LeaderboardView from "@/components/LeaderboardView";

export const metadata: Metadata = { title: "Leaderboard · Capital City" };

export default function LeaderboardPage() {
  return <LeaderboardView />;
}
