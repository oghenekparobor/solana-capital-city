"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { useMemo, type ReactNode } from "react";
import "@solana/wallet-adapter-react-ui/styles.css";

/**
 * Wallets that implement the Wallet Standard (Phantom, Solflare, Backpack, ...) are detected
 * automatically. RPC traffic goes through this app's /api/rpc proxy, so no key reaches the browser.
 */
export default function Providers({ children }: { children: ReactNode }) {
  const endpoint = useMemo(
    () => (typeof window === "undefined" ? "http://localhost:3000/api/rpc" : `${window.location.origin}/api/rpc`),
    [],
  );
  return (
    <ConnectionProvider endpoint={endpoint} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
