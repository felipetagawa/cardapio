#pragma once
// Valores fixos da estação de impressão. Os que vêm do servidor (tamanho do pedaço, pausa,
// espera da confirmação, nome da impressora) chegam em cada consulta; estes são o padrão até lá.

#include <stdint.h>

#define FW_VERSION "1.0.0"
// Endereço do site (na Vercel, com banco Neon), começando com https://. Vazio: digita-se em
// "Endereço do servidor" na página de configuração. Preencha antes de gravar para não precisar.
#define DEFAULT_SERVER_URL ""

// Impressora MPT-II (testada em 30/11). Ordem de preferência do canal de escrita.
#define PRINTER_NAME "MPT-II"
#define SVC_MAIN "E7810A71-73AE-499D-8C15-FAA9AEF0C3F2"
#define CHR_MAIN "BEF8D6C9-9C21-4C9E-B632-BD58C1009F9F"
#define SVC_18F0 "18F0"
#define CHR_2AF1 "2AF1"
#define CHR_2AF0 "2AF0"  // respostas (notify)
#define SVC_ISSC "49535343-FE7D-4AE5-8FA9-9FAFD205E455"
#define CHR_ISSC "49535343-8841-43F4-A8D4-ECBE34729BB3"

// Modo de configuração (rede aberta "Japa-Impressora").
#define AP_SSID "Japa-Impressora"
#define PORTAL_TIMEOUT_MS 900000UL  // 15 min sem uso fecha sozinho

// Placa ESP32-S3-DevKitC-1. Na revisão v1.1 da DevKitC o LED fica no GPIO38.
#define BOOT_BUTTON 0
#define RGB_PIN 48
#define BOOT_HOLD_MS 5000UL

// Reconexão.
#define WIFI_TRY_MS 15000UL              // tempo de cada tentativa de Wi-Fi
#define WIFI_REBOOT_AFTER_MS 600000UL    // 10 min sem Wi-Fi: reinicia
#define WIFI_FAILOVER_MS 120000UL        // Wi-Fi conectado, mas 2 min sem chegar ao servidor: troca de rede
#define WIFI_PROBE_MS 60000UL            // teste da rede da loja estando na reserva: 1 min para o servidor responder
#define WIFI_PRIMARY_RETRY_MS 600000UL   // na reserva, tenta a rede da loja a cada 10 min
#define SERVER_REBOOT_AFTER_MS 900000UL  // 15 min com Wi-Fi e o servidor falhando: reinicia (TLS ou memória presos)
constexpr uint32_t BLE_RETRY_MS[] = {1000, 2000, 5000, 10000, 30000};
constexpr uint32_t SERVER_RETRY_MS[] = {3000, 5000, 10000, 30000};
#define KEEPALIVE_STATUS_MS 60000UL      // confere a impressora parada
#define PAPER_RECHECK_MS 5000UL          // sem papel: confere mais vezes para voltar logo

// Esperas.
#define WDT_TIMEOUT_MS 60000
#define NTP_WAIT_MS 10000UL
#define BLE_SCAN_MS 10000UL
#define BLE_CONNECT_TIMEOUT_MS 8000UL
#define STATUS_WAIT_MS 2000UL
#define HTTP_CONNECT_TIMEOUT_MS 8000
#define HTTP_TIMEOUT_MS 12000
#define TLS_HANDSHAKE_TIMEOUT_S 10
#define OTA_VERIFY_MS 300000UL           // versão nova sem consulta boa em 5 min: volta para a anterior
#define OTA_RETRY_S 3600UL               // download que falhou: a mesma versão só de novo depois de 1 h

// Padrões até a primeira consulta (iguais aos do servidor).
#define DEFAULT_CHUNK_SIZE 100
#define DEFAULT_CHUNK_DELAY_MS 60
#define DEFAULT_CONFIRM_TIMEOUT_MS 30000
#define DEFAULT_POLL_MS 3000UL
#define MAX_JOB_BYTES 65536

#define LOGF(...) Serial.printf(__VA_ARGS__)
