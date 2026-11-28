#pragma once

// Copy this file to "secrets.h" in the same folder before compiling.
// NEVER commit secrets.h to Git (it is excluded in .gitignore).

// Wi-Fi credentials (2.4 GHz network required by ESP8266)
#define WIFI_SSID "YOUR_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"

// Supabase Edge Function endpoint for your BusDekho project
#define SUPABASE_GPS_ENDPOINT "https://mtvxgtxsosjdyojgerfl.supabase.co/functions/v1/gps-update"

// Unique identifier matching the device registered in BusDekho Owner/Admin dashboard
#define DEVICE_UID "BD-ESP8266-01"

// Private per-device authentication token shown once during registration.
// Keep secret; rotate immediately in the dashboard if compromised.
#define DEVICE_TOKEN "bd_dev_REPLACE_WITH_YOUR_PRIVATE_DEVICE_TOKEN"
