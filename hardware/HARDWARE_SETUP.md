# BusDekho Physical GPS Hardware Setup Guide

This guide covers exact wiring, Arduino IDE configuration, and device provisioning for the NodeMCU ESP8266 ESP-12E + NEO-6M GPS + 16x2 I2C LCD tracker.

## 1. Hardware Wiring Table

| Component Pin | NodeMCU ESP8266 Pin | GPIO | Notes |
| --- | --- | --- | --- |
| NEO-6M GPS `TX` | `D5` | GPIO14 | SoftwareSerial RX (9600 baud) |
| NEO-6M GPS `VCC` | `3V3` or `VIN` | — | Check module regulator (most GY-NEO6MV2 boards accept 3.3V–5V) |
| NEO-6M GPS `GND` | `GND` | — | Common ground |
| 16x2 I2C LCD `SDA` | `D7` | GPIO13 | `Wire.begin(D7, D6)` |
| 16x2 I2C LCD `SCL` | `D6` | GPIO12 | I2C Address `0x27` |
| 16x2 I2C LCD `VCC` | `VIN` (5V USB) | — | Backlight requires ~5V for full brightness |
| 16x2 I2C LCD `GND` | `GND` | — | Common ground |
| Green LED (+) via 220Ω resistor | `D1` | GPIO5 | Online / GPS Lock / Sync OK |
| Red LED (+) via 220Ω resistor | `D2` | GPIO4 | Error / Offline / No GPS Data |
| LEDs (-) Cathode | `GND` | — | Common ground |

## 2. Arduino IDE Setup

1. **Install ESP8266 Board Support:**
   - Open **File → Preferences** and add to *Additional Boards Manager URLs*:
     `https://arduino.esp8266.com/stable/package_esp8266com_index.json`
   - Open **Tools → Board → Boards Manager**, search for `esp8266`, and install **esp8266 by ESP8266 Community** (v3.x recommended).
2. **Select Board & Port:**
   - **Board:** `NodeMCU 1.0 (ESP-12E Module)`
   - **Upload Speed:** `115200`
   - **CPU Frequency:** `80 MHz`
   - **Flash Size:** `4MB (FS:2MB OTA:~1019KB)`
   - **Port:** Select your USB-UART COM port (install CP2102 or CH340 driver if not detected).
3. **Install Required Libraries (**Sketch → Include Library → Manage Libraries**):**
   - `TinyGPSPlus` by Mikal Hart
   - `LiquidCrystal I2C` by Frank de Brabander (or compatible `LiquidCrystal_I2C(0x27, 16, 2)`)

## 3. Register Device & Configure `secrets.h`

1. Sign in to the BusDekho website (`roles.html`) as an approved **Bus Owner** or **Admin**.
2. Open **My fleet** (Owner) or **GPS Hardware** (Admin) and register a new GPS device (e.g. `BD-ESP8266-01`), optionally assigning it to one of your buses.
3. Copy the **one-time private device token** (`bd_dev_...`) shown immediately after registration.
4. In `hardware/busdekho_gps_tracker/`, copy `secrets.example.h` to `secrets.h`.
5. Fill in your 2.4 GHz `WIFI_SSID`, `WIFI_PASSWORD`, `DEVICE_UID` (`BD-ESP8266-01`), and `DEVICE_TOKEN` (`bd_dev_...`).
6. Keep `SUPABASE_GPS_ENDPOINT` as:
   `https://mtvxgtxsosjdyojgerfl.supabase.co/functions/v1/gps-update`
7. **Never commit `secrets.h` to Git** (it is listed in `.gitignore`).

## 4. Flash & Verify

1. Open `hardware/busdekho_gps_tracker/busdekho_gps_tracker.ino` in Arduino IDE.
2. Click **Verify/Compile**, then **Upload**.
3. Open **Tools → Serial Monitor** and set baud rate to **115200**.
4. Place the NEO-6M ceramic patch antenna near a window or outdoors with a clear sky view (cold-start satellite lock can take 1–5 minutes).
5. Expected diagnostics:
   - `[WiFi] Connected` and `[NTP] Clock sync complete`
   - LCD switches from `Wait GPS Fix` to `STBY SAT:XX` (if no trip is started yet) or `LIVE SAT:XX` (when the driver starts a trip on the assigned bus).
   - Green LED stays solid ON; Red LED stays OFF.
   - HTTP POST returns `200` every ~10 seconds with valid coordinates.
