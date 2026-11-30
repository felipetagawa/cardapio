#include "led.h"

#include "config.h"

static volatile Led wanted = Led::NoNet;
static volatile bool bootHeld = false;
static volatile bool bootPressed = false;

struct Rgb {
  uint8_t r, g, b;
};

// Brilho baixo: o LED da placa ofusca no máximo.
static Rgb colorOf(Led state) {
  switch (state) {
    case Led::Ok: return {0, 40, 0};
    case Led::Portal: return {0, 0, 50};
    case Led::NoPrinter: return {40, 28, 0};
    case Led::NoNet: return {50, 0, 0};
    case Led::Updating: return {32, 0, 45};
  }
  return {0, 0, 0};
}

static void uiTask(void*) {
  pinMode(BOOT_BUTTON, INPUT_PULLUP);
  uint32_t pressedSince = 0;
  bool wasPressed = false;
  Rgb shown{1, 1, 1};  // força a primeira escrita
  for (;;) {
    uint32_t now = millis();
    bool pressed = digitalRead(BOOT_BUTTON) == LOW;
    if (pressed && !wasPressed) pressedSince = now;
    if (pressed && now - pressedSince >= BOOT_HOLD_MS) bootHeld = true;
    wasPressed = pressed;
    bootPressed = pressed;

    Led state = bootHeld ? Led::Portal : wanted;
    Rgb c = colorOf(state);
    if (state == Led::Portal && (now / 400) % 2) c = {0, 0, 0};
    if (c.r != shown.r || c.g != shown.g || c.b != shown.b) {
      rgbLedWrite(RGB_PIN, c.r, c.g, c.b);
      shown = c;
    }
    vTaskDelay(pdMS_TO_TICKS(50));
  }
}

void ledBegin() {
  xTaskCreatePinnedToCore(uiTask, "ui", 4096, nullptr, 1, nullptr, 1);
}

void ledSet(Led state) {
  wanted = state;
}

bool ledBootHeld() {
  return bootHeld;
}

bool ledBootPressed() {
  return bootPressed;
}
