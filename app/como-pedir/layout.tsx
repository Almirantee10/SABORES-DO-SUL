import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Como pedir | Sabores do Sul Palmas-TO",
  description: "Três passos para encomendar: monte o pedido, envie pelo WhatsApp e receba ou retire.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
