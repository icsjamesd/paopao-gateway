# PaoPao Gateway

PaoPao Gateway is based on TextBee revision `5f339bed9379f9c896505860bacd8cb7f4d30214`. The source for this gateway and Android app is available under the terms in [LICENSE](LICENSE). Upstream copyright and project history remain in this repository.

- Build the NestJS API with `docker build -f api/Dockerfile api`.
- Build the gateway companion dashboard with `docker build -f web/Dockerfile.paopao web`. Configure its PaoPao Connect, source and signed APK HTTPS URLs at runtime.
- Use the PaoPao Connect operations runbook for Dokploy, MongoDB, Redis, Firebase and pilot setup.
- Build and sign the Android APK using [the Android build instructions](android/BUILD_VARIANTS_SETUP.md). The signing key and Firebase service account must never be included in this source repository.

The managed gateway accepts backend traffic from PaoPao Connect. Owners approve a phone through the SMS Gateway settings in Branch Studio. SMS delivery through that device depends on its network, selected SIM and carrier service.
