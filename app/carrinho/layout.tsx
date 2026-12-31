import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Meu pedido | Sabores do Sul",
  description: "Confira seu pedido e envie pelo WhatsApp.",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
