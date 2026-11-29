#pragma once

// Copy this file to device_config.h (git-ignored) and fill in values locally.
// Device firmware can be extracted from physical hardware; treat Wi-Fi and
// device credentials as revocable secrets and rotate the WatFlow token if lost.
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
const char* WATFLOW_ENDPOINT = "https://your-watflow-domain.example/api/devices/readings";
const char* DEVICE_TOKEN = "wf_replace_with_token_from_equipment_page";

// Paste the PEM root/intermediate CA appropriate for the production endpoint.
// Do not replace certificate validation with setInsecure().
const char* ROOT_CA_PEM = R"WATFLOW_CA(
-----BEGIN CERTIFICATE-----
REPLACE_WITH_THE_CA_CERTIFICATE_CHAIN
-----END CERTIFICATE-----
)WATFLOW_CA";
