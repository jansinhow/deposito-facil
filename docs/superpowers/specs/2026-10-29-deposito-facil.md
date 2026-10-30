# Depósito Fácil — Especificação (versão online)

Sistema de gestão para depósitos de gás (GLP) e água mineral, começando por Itaboraí (RJ).
Referência visual e de regras: `docs/prototipo.html` (protótipo aprovado, roda só no navegador).

## Quem usa

| Perfil | Onde | O que faz |
|---|---|---|
| Dono (`dono`) | Computador ou celular | Tudo: pedidos, caixa, estoque, fiado, Gás do Povo, recompra, mapa, configurações, convidar equipe |
| Atendente (`atendente`) | Balcão | Tudo do dono, menos configurações e convidar equipe |
| Entregador (`entregador`) | Celular | Vê pedidos livres e os seus, pega pedido, conclui entrega, envia localização |
| Cliente final | Link público, sem login | Faz pedido e acompanha a situação |

Vários depósitos usam o mesmo sistema. Cada depósito só enxerga os próprios dados.

## Funcionalidades

**V1 (dia a dia)**
1. Central de pedidos: telefone, WhatsApp, balcão, link do cliente. Situações: novo → em rota → entregue | cancelado.
2. Entregadores: atribuir pedido, concluir entrega com forma de pagamento, acerto do fim do dia (dinheiro esperado × entregue).
3. Caixa: fechamento diário por forma (dinheiro, Pix, cartão, repasse Gás do Povo), saídas, dinheiro esperado na gaveta.
4. Clientes: criados no primeiro pedido (chave: telefone), histórico, observações.

**V2 (controle)**
5. Estoque de cheios e vazios por produto (P13, P45, água 20 L); entrega baixa cheios e soma vazios recolhidos; carga do fornecedor troca vazios por cheios e lança saída.
6. Fiado: quem deve, quanto, desde quando; receber lança entrada no caixa.
7. Gás do Povo: 1 P13 por vale, código obrigatório na entrega; marcar repasses recebidos (entrada no caixa). Valor do repasse configurável.
8. Recompra: ciclo médio de compra por cliente e produto; lista de quem deve acabar em até 3 dias, com mensagem pronta de WhatsApp.

**Novo nesta versão: mapa em tempo real**
9. O entregador liga "Iniciar expediente" e consente com o envio de localização. Enquanto o expediente está ligado e a tela do app aberta, o celular envia a posição a cada 20 s (no máximo).
10. Dono e atendente veem no mapa a posição atual de cada entregador (atualiza ao vivo) e o trajeto do dia.
11. Ao encerrar o expediente, o envio para. Nada é rastreado fora do expediente (LGPD).

## Fora do escopo agora
App Android/iPhone (rastreio com tela bloqueada), domínio próprio, emissão de nota fiscal, pagamento online, geocodificação dos endereços dos clientes.

## Infraestrutura
Supabase (banco, login, tempo real) + Vercel (site estático). Sem chaves secretas no código do site: só URL do projeto e publishable key.
