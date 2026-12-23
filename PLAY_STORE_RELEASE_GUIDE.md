# Google Play release checklist — Hopstop: Bunny Jam

This project is not yet ready for production. The owner has not supplied a public support email or AdMob account. Never put credentials or keystores in source control.

## Project behavior

- The mobile age screen requires an explicit birth year, without an adult default. A conservative estimate is recomputed at each launch. Existing v1 age profiles are not reused because they could have been created by accepting an adult default.
- Players who could be under 16 can play but the app does not explicitly initialize the AdMob/UMP SDK or request ads for them. This reduces monetization from that group; it does not by itself establish Families compliance. Web preview grants demo rewards without ads.
- For older players, the app requests UMP consent before initializing ads and does not request ads on a consent error. Configure and publish the relevant privacy messages in AdMob and test required regions and privacy choices on devices. Age-related settings and SDK behavior must be reviewed whenever SDK versions or the monetization strategy change.
- Android does not check the web/GitHub release manifest and is updated through Google Play. Web deployments keep their own update flow.

## Before Play submission

1. Choose and accurately declare the intended audience. The cartoon art may appeal to children; Google evaluates the listing and app. If any target audience includes children, complete the Families review, including SDK, content, ads, and all network traffic. Verify the merged manifest and SDK behavior as well as the app code for potentially under-16 players; bundled SDKs may initialize automatically.
2. Replace the placeholder email in `public/privacy.html` and `public/support.html` with a real monitored public contact. Confirm the developer identity and every statement in the privacy policy. Review network traffic and third-party SDK handling, fill Play's Data safety form accurately, and publish the policy at an active URL linked both in Play Console and in the app.
3. Set up Play Console identity, content rating, app access, advertising declaration, target audience, Data safety, store screenshots, and signing. Test on real Android devices, including low-end devices, offline launch, age boundaries, ad availability, consent errors, and changing consent. Test the actual signed release AAB and inspect the merged manifest and included SDKs. A successful web build is not Android release verification.
4. In each relevant track's **Countries / regions** settings, exclude Vietnam and check that future countries are not automatically added. This controls Play distribution, not all legal or tax obligations or copies obtained by other channels. See https://support.google.com/googleplay/android-developer/answer/6223646.
5. If the account is a personal developer account created after 13 November 2023, run a closed test with at least 12 opted-in testers continuously for 14 days before applying for production access. See https://support.google.com/googleplay/android-developer/answer/14151465.
6. Build a signed test AAB via GitHub Actions with `admob_env=test`; Google test ads do not generate revenue. Follow Google's invalid-traffic policy and never click your own live ads.

## Before enabling real ads

1. Create an AdMob account and Android app. Complete identity, address, payment, and tax details as requested by Google, based on your actual circumstances. Do not assume a particular tax form, treaty claim, withholding rate or bank currency applies. Seek qualified tax advice where needed. See https://support.google.com/admob/answer/11601831.
2. Create a rewarded ad unit. Interstitial ads are disabled in this version. Configure `ADMOB_ANDROID_APP_ID`, `VITE_ADMOB_ANDROID_REWARDED_ID` as GitHub Actions secrets. Configure the release signing secrets listed in the workflow. Never share passwords in chat.
3. Replace the publisher ID in `public/app-ads.txt` with the actual AdMob publisher ID. Deploy it on the developer website domain linked on the Play listing. Verify app-ads.txt and app readiness in AdMob. See https://support.google.com/admob/answer/14538460.
4. Configure and publish required UMP messages in AdMob. Test consent, decline, privacy options, errors, online/offline transitions, child-age behavior, rewarded completion and each optional reward placement on actual Android builds. Ensure privacy policy and Data safety match actual SDK behavior and mediation partners.
5. Run the production workflow only after these steps. It checks required production IDs, matching publisher ID, contact placeholders, and signing secrets; it does not prove ownership, valid signing, policy compliance, published web content, or approval. Upload a signed AAB with an increased version code and review it before release.

Useful sources: https://developers.google.com/admob/android/privacy ; https://support.google.com/googleplay/android-developer/answer/9893335 ; https://support.google.com/googleplay/android-developer/answer/10144311.
