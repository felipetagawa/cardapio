import type { Metadata } from "next"
import { SHOP_WHATSAPP } from "@/lib/config"
import { waLink } from "@/lib/domain/whatsapp"

export const metadata: Metadata = { title: "Privacidade - Japa Pastel" }

const SECTIONS: [string, string][] = [
  [
    "O que guardamos",
    "Quando você faz um pedido, pelo site ou pelo WhatsApp, guardamos seu nome, telefone, endereço de entrega, o que pediu e a forma de pagamento. Não pedimos nem guardamos número de cartão ou senha.",
  ],
  [
    "Para que usamos",
    "Só para atender você: montar o pedido, fazer, entregar e resolver algum problema. Não vendemos seus dados nem mandamos propaganda.",
  ],
  [
    "Mensagens do WhatsApp",
    "As mensagens que você manda para fazer um pedido podem ser lidas por um programa, com a ajuda da inteligência artificial do Google, que separa os itens, o endereço e o pagamento. Uma pessoa da loja pode ver a conversa. O texto é apagado do nosso sistema em até 30 dias. Áudios e fotos não são guardados nele.",
  ],
  [
    "Quem mais recebe",
    "Só os serviços que fazem o sistema funcionar: WhatsApp (Meta), Google (leitura das mensagens e mapa) e as empresas que hospedam o site e o banco de dados.",
  ],
  [
    "Seus direitos",
    "Você pode pedir para ver, corrigir ou apagar seus dados a qualquer momento. É só escrever para a loja no WhatsApp.",
  ],
]

/** Política de privacidade. A Meta exige um endereço público como este para publicar o aplicativo do WhatsApp. */
export default function PrivacyPage() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-7 px-5 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-[34px] leading-tight">Privacidade</h1>
        <p className="text-[17px] text-jp-muted">Como a Japa Pastel, de José Bonifácio (SP), cuida dos seus dados.</p>
      </header>
      {SECTIONS.map(([title, text]) => (
        <section key={title} className="flex flex-col gap-1.5">
          <h2 className="text-[19px] font-bold">{title}</h2>
          <p className="text-[17px] leading-relaxed text-jp-ink/90">{text}</p>
        </section>
      ))}
      <a href={waLink(SHOP_WHATSAPP, "Oi! Quero falar sobre os meus dados.")} className="text-[17px] font-bold underline underline-offset-4">
        Falar com a loja no WhatsApp
      </a>
      <p className="text-[15px] text-jp-muted">Atualizada em 23 de dezembro de 2026.</p>
    </main>
  )
}
