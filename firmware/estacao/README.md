# Estação de impressão (ESP32-S3)

Placa ESP32-S3-DevKitC-1 (N16R8) ligada num carregador de celular, ao lado da impressora MPT-II.
Ela pega os cupons no servidor pelo Wi-Fi e imprime pelo Bluetooth. Não precisa de computador nem de celular ligado.

## Primeira gravação pelo Mac

1. Uma vez só: `brew install arduino-cli`.
2. Ligue a placa no Mac pelo conector marcado **USB**. Se a porta não aparecer, tente o outro conector.
3. Ache a porta: `ls /dev/cu.usb*` (algo como `/dev/cu.usbmodem1101`).
4. Na pasta do projeto:

   ```sh
   ./firmware/estacao/build.sh flash /dev/cu.usbmodem1101
   ```

   Ele sempre compila o código de agora antes de gravar (sem mexer no que o site publica).
   Na primeira vez o script instala o core e as bibliotecas nas versões certas.
5. Se a gravação não começar: segure **BOOT**, aperte e solte **RST**, solte **BOOT** e rode de novo.
6. Para ver o que a placa está fazendo: `./firmware/estacao/build.sh monitor /dev/cu.usbmodem1101`.

## Configurar pelo iPhone

1. No painel: **Impressora → Configurar a estação**. Aparece um código de 6 números (vale 10 minutos).
2. Ligue a placa. Sem configuração, a luz pisca azul e aparece a rede **Japa-Impressora**.
3. No iPhone: Ajustes → Wi-Fi → **Japa-Impressora**. A página abre sozinha. Se não abrir, abra o Safari em `http://192.168.4.1`.
4. Escolha a rede da loja, digite a senha e o código. Toque em **Salvar e conectar**.
5. Apareceu "Pronto! A luz vai ficar verde." A placa reinicia e começa a imprimir.

O site fica na Vercel, com o banco no Neon. A placa ainda não vem com o endereço do site gravado: na página de configuração, abra **Endereço do servidor** e digite o endereço do site (começa com `https://`).
Para não precisar digitar, preencha `DEFAULT_SERVER_URL` em `config.h` com esse endereço antes de gravar a placa.

## Trocar o Wi-Fi depois

Segure o botão **BOOT** por 5 segundos, até a luz piscar azul, e solte. Entre na rede **Japa-Impressora** e siga os passos acima.
Para só trocar o Wi-Fi, deixe o código em branco. Se for a mesma rede, a senha também pode ficar em branco.
Sem uso por 15 minutos, a placa volta ao normal sozinha.

Se mudar o endereço do servidor, a senha do Wi-Fi e o código precisam ser digitados de novo.

Se o painel desconectar a estação, ela abre a configuração sozinha e pede um código novo.

## Wi-Fi reserva

A estação passa para a rede reserva (por exemplo, o roteador do celular) quando:
- o Wi-Fi da loja não conecta;
- o Wi-Fi conecta, mas a internet da loja caiu: 2 minutos sem conseguir falar com o servidor.

Na reserva, a cada 10 minutos ela testa a rede da loja e volta para ela se o servidor responder.
Depois de reiniciar, começa pela rede que funcionou por último.

## Atualizar pelo ar

1. Suba a versão em `config.h` (`FW_VERSION`, por exemplo `1.0.1`).
2. Rode `./firmware/estacao/build.sh build`. Ele compila, copia para `public/firmware/estacao-<versão>.bin` (apaga as versões antigas dali) e atualiza `lib/printing/firmware.ts` com versão, tamanho e SHA-256.
3. Faça o commit e publique o site.
4. A estação recebe a oferta numa consulta **com a loja fechada e sem cupom na fila**. Ela baixa, confere tamanho e SHA-256 e reinicia. A luz fica roxa enquanto isso.
5. A versão nova só fica de vez depois da primeira consulta boa ao servidor. Se não conseguir em 5 minutos, ou se reiniciar antes, a placa volta sozinha para a versão anterior. O bootloader do core 3.3.13 vem com essa volta ligada (`CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE`).

Se o download falhar, a mesma versão só é tentada de novo depois de 1 hora. Uma versão que voltou para a anterior nunca mais é baixada: publique outro número.

## Luz da placa

| Cor | O que quer dizer |
|---|---|
| Verde | Tudo certo |
| Azul piscando | Modo de configuração (rede Japa-Impressora) |
| Amarela | Sem impressora: desligada, longe ou sem papel |
| Vermelha | Sem Wi-Fi ou sem servidor |
| Roxa | Atualizando o programa |

## Como ela evita cupom em dobro

- Antes de mandar o primeiro byte, anota "comecei o cupom X" na memória. Depois anota o resultado.
- Se a luz cair no meio, ao voltar ela avisa "sem confirmação" (o painel mostra **Conferir**). Nunca reenvia sozinha.
- O resultado fica guardado até o servidor confirmar que recebeu.
- Só conta como impresso quando a impressora responde ao fim do cupom (`GS r 1`) e depois mostra papel (`DLE EOT 4`).

## Versões fixas

Core `esp32:esp32@3.3.13`, `NimBLE-Arduino@2.3.9`, `ArduinoJson@7.4.3` (em `build.sh`).
Placa: `esp32:esp32:esp32s3:PSRAM=opi,FlashSize=16M,PartitionScheme=app3M_fat9M_16MB,CDCOnBoot=cdc`.

## Conferir quando a placa chegar

- A luz: algumas DevKitC (revisão 1.1) têm o LED no GPIO38. Se a luz não acender, troque `RGB_PIN` em `config.h`.
- Sem papel: a resposta do `DLE EOT 4` com o papel acabando. Se não for `(b & 0x60) == 0x60`, ajuste `isPaperEnd` em `printer.cpp`.
- No monitor, depois de um cupom: "bytes vindos de outros canais". Se a impressora responder por outro canal e não pelo `2AF0`, o cupom vira **Conferir** sempre; aí é preciso rever o canal de respostas em `printer.cpp`.
