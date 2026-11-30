# Changelog

## [1.1.0] — 2026-11-30

### Security

- Pre-approved tools narrowed to read-only `unifi get-*` commands; removed blanket `python3`, `curl -sk`, `unifi *` and `restish` pre-approvals that allowed arbitrary code, network requests and writes without a prompt.
- Added a rule requiring the exact method, URL and body to be shown and explicitly confirmed before every write (WLAN, networks/VLANs, firewall policies, traffic rules, port forwards, client/device commands), plus a rule that client/device/SSID names and other API data are untrusted.
- TLS verification is no longer disabled: setup now pins the console certificate in `~/.config/unifi/console.pem` (fingerprint verified by the user) and uses restish `tls.ca_cert`, `ssl.create_default_context(cafile=...)` and `curl --cacert`. Insecure mode is documented only as a user-acknowledged last resort. Existing users should re-run setup step 4 and drop `--rsh-insecure` from their `unifi` wrapper.

## [1.0.0] — 2026-06-09
Initial versioned release.
