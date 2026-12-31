import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cardápio de salgados, buffet e bolos | Sabores do Sul",
  description: "Preços de salgados fritos e assados por cento, minis para buffet, bolos e pão de queijo em Palmas-TO.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
