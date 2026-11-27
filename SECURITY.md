# Security and privacy

Use the repository’s **Security → Report a vulnerability** form when GitHub private vulnerability reporting is enabled. If the form is unavailable, ask the maintainer for a private reporting channel without describing the issue in a public thread.

Include the affected commit or tool version, the impact, and a minimal description that uses synthetic inputs. Keep credentials, device endpoints and identifiers, certificate material, private paths, and unredacted logs out of issues, pull requests, and shared recordings.

Keep device settings in ignored local configuration. TSUKUYOMI uses local artwork and offline tooling. Optional weather uses the fixed Open-Meteo endpoint. KAGAMI adds no network access to the widget.

Use the [local artwork importer](docs/INSTALL.md#import-local-artwork) for
private images. The public source check rejects artwork and private file types.

Use the [publication checklist](docs/PUBLIC_RELEASE.md) for verification and historical-exposure handling.

The [public-source workflow](docs/PUBLIC_RELEASE.md) keeps the private history
and device build separate. Report historical exposures privately. Use the
Blue Hour desktop stage or synthetic inputs when reproducing public reports.
