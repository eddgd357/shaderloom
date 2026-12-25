# Security Policy

## Supported Versions

Security fixes are applied to the latest minor release on the `main` branch.

| Version | Supported |
| ------- | --------- |
| 1.x     | Yes       |

## Reporting a Vulnerability

If you discover a security vulnerability in ShaderLoom — including issues in
graph deserialization, standalone HTML/GLSL export escaping, texture image
handling, ZIP archive generation, or the headless CLI — please **do not** open
a public GitHub issue.

Instead, report it privately using one of the following channels:

1. **GitHub Security Advisories** (preferred): open a draft advisory from the
   repository's **Security** tab (`https://github.com/eddgd357/shaderloom/security/advisories/new`).
2. **Maintainer contact**: reach out privately to the project maintainers listed
   on the repository profile if advisories are unavailable.

Please include:

- A concise description of the issue and its potential impact.
- Minimal reproduction steps or a sample `.shaderloom.json` graph (if safe to share).
- Your environment (OS, browser and GPU driver for studio issues, or Node.js version for CLI issues).

## Response Timeline

- **Initial acknowledgment**: within 72 hours.
- **Triage and remediation plan**: within 7 days for confirmed vulnerabilities.
- **Disclosure**: coordinated disclosure once a patched release is available.

## Scope Notes

ShaderLoom runs entirely locally in the browser and via the Node.js CLI with no
backend server, telemetry, or external runtime API calls. Areas of particular
security focus include:

- Untrusted `.shaderloom.json` files loaded into the studio or CLI (prototype
  pollution, malformed fields, excessive graph sizes).
- Escaping of generated GLSL and shader metadata when exporting standalone HTML
  files.
- User-imported image data URLs and offscreen WebGL2 texture uploads.
