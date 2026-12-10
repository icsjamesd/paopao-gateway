# Build and release PaoPao Gateway for Android

The production APK uses the package `ph.paopao.gateway`. The development build uses `ph.paopao.gateway.dev`. Build with the Android SDK Platform 37 and the JDK required by the repository's Gradle wrapper and Android Gradle Plugin.

1. In the Firebase project that the gateway API uses for Cloud Messaging, register the Android app with its package name. Put its configuration in `app/src/prod/google-services.json` or `app/src/dev/google-services.json` for the appropriate build. Keep these files out of source control.
2. For the production release, set `PAOPAO_GATEWAY_KEYSTORE_PATH`, `PAOPAO_GATEWAY_KEYSTORE_PASSWORD`, `PAOPAO_GATEWAY_KEY_ALIAS`, and `PAOPAO_GATEWAY_KEY_PASSWORD` through the release environment. You can use an ignored local `keystore.properties` for a manual build. Keep the production signing key and its backup under the release team's control so future APKs can update existing installs.
3. From `android/`, run:

   ```sh
   ./gradlew testProdDirectDebugUnitTest lintProdDirectRelease assembleProdDirectRelease
   ```

   On Windows, use `gradlew.bat`. The production API defaults to `https://gateway.paopao.ph/api/v1/`. For an isolated environment, set `-PpaopaoGatewayApiBaseUrl=https://<host>/api/v1/` and use a Firebase configuration for that environment.

4. Find the APK under `app/build/outputs/apk/prodDirect/release/`. Verify it with Android SDK `apksigner verify --print-certs <apk>`, confirm the expected package and version, and record its SHA-256. Publish it with the matching AGPL-3.0 source revision and release notes. Install release updates with the same signing certificate and a higher version code.

On a pilot phone with Google Play services, an active SMS-capable SIM, and Internet access, install the signed APK and select **Pair phone**. An owner enters the displayed code in **PaoPao Gateway** in PaoPao Connect. Grant send SMS and SIM detection permissions. If the phone has two SIMs, select the business SIM in Settings and confirm the sender number with a test message. The carrier may charge for each SMS segment.

Verify an OTP and an opted-in campaign, check the status in Connect, and test an expired OTP with Internet temporarily disabled on the phone. Disable or disconnect the old phone locally before switching devices to clear work already queued there. Keep the previous APK and its matching API image available during rollout.
