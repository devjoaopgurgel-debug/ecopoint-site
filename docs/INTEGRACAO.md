# Integração ECOPOINT · API v1

## Máquina física autorizada

Use HTTPS e `Authorization: Bearer <credencial-da-máquina>`. Cadastre e ative o equipamento na administração. A senha aleatória é mostrada uma vez e o servidor armazena seu hash. Substituir a credencial invalida a anterior.

| Ação | Requisição | Resposta |
| --- | --- | --- |
| `POST /api/v1/machine/status` | Corpo vazio | Registra contato e devolve `maintenance`, `max_weight` e `review_threshold`. |
| `POST /api/v1/machine/identify` | `{"code":"ECO-…"}` | `id` da sessão de cinco minutos e `expires_at`. A substituição do QR invalida sessões pendentes. |
| `POST /api/v1/machine/deposit` | `sessionId`, `operationId` UUID, `material` (`PET`, `METAL`, `PAPEL`) e `weight` em gramas inteiras | Identificador, peso, material, pontos e status. |
| `POST /api/v1/machine/fault` | `eventId` UUID e código curto, como `DOOR_OPEN` | Confirmação idempotente da notificação. |

Persista o UUID e os dados antes de transmitir. Em erro transitório, repita o mesmo pedido. O servidor aceita uma operação por sessão e retorna o registro existente para uma repetição equivalente. Um UUID reutilizado com outro conteúdo retorna 409. Respostas 400, 401, 403 e 404 exigem correção local ou nova identificação. Em 429 ou 503, espere antes de reenviar. O controlador só deve enviar uma leitura de equipamento autorizado quando o material, o peso e o ciclo tiverem sido validados no equipamento.

O servidor calcula a pontuação por divisão inteira. As regras iniciais são PET 10 g/pt, metal 5 g/pt e papel 10 g/pt. O depósito armazena a taxa aplicada. Acima do limite de revisão, recebe zero pontos até decisão administrativa. A aprovação usa a taxa gravada e credita uma vez. Rejeição ou cancelamento registra a justificativa sem crédito.

## Gateway 3D

Para vincular o QR de contas de produção a operações simuladas, use a [integração online](INTEGRACAO_ONLINE.md). O fluxo abaixo descreve a feira local e o modo anônimo legado.

O navegador usa `/api/demo/*` no próprio gateway 3D. Só o gateway, autenticado individualmente, envia o token para `/api/v1/demo/*` no servidor do site. Ele nunca repassa credenciais de banco ou o token ao navegador.

Na instalação Windows de feira a sequência `fair-identify → fair-start → fair-complete` associa um QR local à sessão de quinze minutos e ao UUID idempotente do ciclo. `fair-start` recebe o material e fixa peso fictício e taxa. `fair-complete` exige que o ciclo tenha decorrido e acrescenta um depósito marcado `demo` somente no banco local isolado. `fair-cancel` invalida o ciclo antes do crédito. A aprovação administrativa mantém a origem.

O modo anônimo `start → complete → result` existe também no 3D separado. Usa um papel restrito à tabela `demo.operations`, sem acesso às contas e carteiras. Ambos os modos retornam `realCredits: 0`. A integração com ESP32 só foi preparada no protocolo.
