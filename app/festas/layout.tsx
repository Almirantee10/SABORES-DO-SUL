import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Salgados para festas e eventos em Palmas | Sabores do Sul",
  description: "Calcule quantos salgados pedir para sua festa ou reunião e encomende pelo WhatsApp.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
