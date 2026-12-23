# BINGO 75 — V6 (V5 corrigida + teste de queda de Internet)

Mesmo layout do V5. Correções de bugs, segurança e funcionamento offline. Compartilha o nó `bingo_evento` do Firebase com o V7 (podem ser testados lado a lado, inclusive controle V6 + telão V7).

## Correções principais
| # | Problema no V5 | Correção no V6 |
|---|---|---|
| 1 | Página travava até o SDK do Firebase falhar (Wi-Fi sem Internet): `config` só rodava depois dos scripts do gstatic | SDK carregado dinamicamente com timeout; a página abre na hora em modo local e reconecta sozinha |
| 2 | Fila offline antiga **ressuscitava bolas** após um Reiniciar feito por outro painel | Cada operação leva a "época" (`resetToken`); operações de antes do reinício são descartadas |
| 3 | Dois Reiniciar simultâneos zeravam a partida nova | Idem (época) |
| 4 | Bola repetida trocava a bola atual no telão | Operação sem efeito não altera o estado |
| 5 | Contagem do desempate podia ser reiniciada após revelar | `START_COUNTDOWN` só a partir de "preparado"; `REVEAL` só em "contagem" e na mesma rodada |
| 6 | Telão ficava preso em "0" se o controle caísse | Telão também revela (idempotente) após 1,2 s |
| 7 | Nome gigante / milhares de participantes vindos do Firebase | Limite de 12 participantes e 28 caracteres; pedras únicas obrigatórias |
| 8 | Regras do Firebase 100% abertas (qualquer um grava qualquer coisa) | `regras-firebase-V6.json` com validação de esquema, sem apagar o nó e sem regredir `resetToken` |
| 9 | Service Worker: Wi-Fi sem Internet deixava o carregamento lento | Rede com timeout de 3,5 s → cache; SDK do Firebase pré-cacheado |
| 10 | Fila: `shift()` por posição podia remover a ação errada | Remoção por `opId` |
| 11 | Sorteio com leve viés de módulo | Amostragem por rejeição |
| 12 | Sem aviso de falta de Internet; tecla S segurada gerava alertas; reiniciar não limpava bola pendente de outro painel | Banner no controle, aviso no telão, `ev.repeat`, limpeza por época, confirmação ao limpar fila, aviso ao fechar com fila pendente, Wake Lock no telão |

## Antes do evento
1. Publique `regras-firebase-V6.json` no **Simulador de regras** do Console e teste uma gravação antes de publicar (não foi possível testar as regras aqui).
2. Confira o `apiKey` (38 caracteres no arquivo; chaves costumam ter 39).
3. Abra uma vez cada página com Internet para o Service Worker guardar o cache.

## Limitações conhecidas
- Telão e controle em **aparelhos diferentes** só sincronizam com Internet/Firebase; sem rede, cada aparelho opera sozinho (fila é enviada ao voltar).
- Sem login, as regras não impedem alguém com a URL de gravar dados *válidos*. Para segurança real: Firebase Authentication anônima + App Check.
- As pedras do desempate ficam no banco até a revelação (visíveis a quem inspecionar a rede).

---
## Atualização final (desempate seguro + offline reforçado)
- **Pop-up ao sair do desempate:** "Voltar ao Bingo?" (Ficar no desempate / Voltar ao Bingo). Vale no controle e na tela dedicada. Esc ou toque fora cancela.
- **Pop-up ao entrar:** "Abrir desempate no telão?" evita troca acidental do telão ao vivo.
- **Saída sempre liberada:** funciona antes, durante e depois da contagem, e mesmo com bola pendente (a bola continua pendente e pode ser enviada depois).
- **Corrigido:** sair no meio da contagem fazia o telão ser puxado de volta ao desempate cerca de 5 s depois. Agora, ao voltar ao bingo (ou enviar uma bola), o desempate é encerrado de vez.
- **Sem Internet:** a página abre na hora; bolas ficam salvas no aparelho (controle e telão) e sincronizam sozinhas quando a conexão volta, sem perder nada.
