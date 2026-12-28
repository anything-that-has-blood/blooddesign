# Telemetry for your own server

28 December 2026

Whoever runs blooddesign can now see how the server is doing. It sends traces, metrics and logs to any collector that supports OpenTelemetry.

- Set `OTEL_EXPORTER_OTLP_ENDPOINT` to the address of your collector. Without it, nothing is sent.
- Traces show each request with its SQL statements. Links with a secret, request bodies and the parameters of statements are not recorded.
- The server now uses Bloodline 0.16.0.

See [Telemetry](../HOSTING.md#telemetry).

The [program to install](2026-12-28-one-program.md) has this from version 0.2.0. The line that installs it also updates it.
