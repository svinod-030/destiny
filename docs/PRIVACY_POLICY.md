# Privacy Policy for RoadTrip

**Last Updated:** December 21, 2026

RoadTrip is a free app that lets a group of people share their live location with each other on the way to a shared destination. This page explains what data RoadTrip collects, how it's used, and how it's shared, so you can decide whether to use the app.

RoadTrip has **no accounts and no login screen**. There's no email, password, or phone number involved anywhere in the app.

## Information We Collect

### Display Name
The first time you open RoadTrip, you're asked for a display name — just so the rest of your group can tell you apart on the map. This name is stored on your device. When you're part of a journey, it's shared with the other members so they can see whose location marker is whose, and it stays in their journey history (and yours) after the journey ends.

### Location Data
While you're actively part of a journey (from the moment you create or join one, until you leave or it ends), RoadTrip reads your device's GPS location and shares it with the other members of that same journey so everyone can see each other's position and distance to the destination on a live map.

- By default, location is only tracked **while the app is open and in the foreground** — it stops as soon as you background or close the app.
- When you start or join a journey, you're asked whether to allow "Always" (background) location access so your position keeps updating for the group even while you're using another app, like Maps for directions. This is optional: if you decline or only grant "While Using the App," RoadTrip falls back to foreground-only tracking with no loss of functionality besides that pause when backgrounded.
- Whenever background tracking is active, RoadTrip shows a persistent notification ("Journey in progress") for as long as it's happening, so it's never hidden from you.
- Location is **not tracked at all** unless you are actively in a journey, and any background tracking stops the moment you leave or end that journey (which also removes the notification).
- Your location, your remaining distance and your estimated time of arrival are shared with the other members of the same journey (identified by a private journey code). Anyone who has that code can see the journey, so share it only with people you trust. We never publish your location.
- To draw your driving route and estimate your arrival time, your current position is sent through our servers to Google Maps Platform.

### Device Identifier
RoadTrip uses Firebase Anonymous Authentication to give your device a random, non-identifying ID. This ID isn't linked to your name, email, or any other personal information — the app's backend uses it to tell which location update came from which device within a journey, to enforce that you can only ever update your own location, to keep your journey history, and to limit how many searches and route requests a device can make per day.

### Camera
If you scan a QR code to join a journey, RoadTrip briefly uses your camera to read the code. Nothing captured by the camera is stored, saved, or transmitted anywhere — it's used only to decode the QR code on your device in that moment.

### Journey History
A list of journeys you've created or joined — destination, any intermediate stops, your role, timestamps, and the display names of the people who took part — is stored on your device and also synced to our Firestore database under your anonymous device ID. Only you can read or change your own history, and we don't sell it. You can delete any past journey from your history in the app. Deleting it doesn't remove the other members' own copies. If you uninstall the app or clear its data, your history isn't restored when you reinstall. The copy stored in our database isn't removed automatically, so delete any entries you don't want kept before you uninstall.

### Usage Analytics
RoadTrip uses Google Analytics for Firebase to understand which features people use, so we can improve the app.

We record these actions:

- finishing the introduction and saving a display name
- creating a journey (with the number of stops)
- opening or sharing an invite
- joining a journey (by code, camera or gallery image), or failing to join
- ending (with the number of members) or leaving a journey
- opening your journey history (with the number of journeys in it) or a past journey
- repeating or deleting a past journey
- problems with location sharing: when it fails to start or to send an update (with a short error code), and, after the app has been in the background during a journey, how long it was there, how many updates were sent, how delayed they were and how far in metres the last one sent was from where you ended up

The events we record never include your name, your location, a destination or a journey code.

Google Analytics also collects some information automatically, such as an app instance identifier, your device's advertising ID, device model, operating system, app version, language, how long and how often the app is used, and your approximate location (country or city) derived from your IP address. You can reset or delete your advertising ID in your device's settings. This data is kept by Google according to our Google Analytics retention settings.

## How Journey Data Is Stored and Deleted

While a journey is active, its destination, stops and each member's name, location, remaining distance and estimated arrival time are stored in a Firestore database (provided by Google Firebase) so they can sync live between everyone's devices. When the journey creator ends the journey, that live data, including everyone's locations, is **deleted immediately**. The journey history described above is kept until you delete it. If you leave a journey without ending it, your location is removed from that journey, though the journey itself continues to exist for the remaining members until they end it.

## Third-Party Services

RoadTrip relies on the following third-party services to function. Each is governed by its own privacy policy, which we encourage you to review:

- **Google Firebase** (Authentication, Firestore, Cloud Functions, App Check and Google Analytics) — used to sync journey, location, and journey-history data, to run our server functions, to check that requests come from a genuine copy of the app (which includes Google Play Integrity on Android), and to measure app usage. See [Google's Privacy Policy](https://policies.google.com/privacy).
- **Google Maps Platform** (Maps SDK, Places API and Routes API) — used to display the map, search for places and calculate driving routes. The search text you type, the location used to rank nearby results, and the start, stops and destination of a route are sent to Google. See [Google's Privacy Policy](https://policies.google.com/privacy).
- **Google AdMob** (Google Mobile Ads SDK) — used to show ads in the app. Ad display is controlled by a remote setting and may not always be active. To serve ads, AdMob may collect device and advertising identifiers (such as your device's advertising ID) and use them for ad delivery and, where applicable, ad personalization. See [Google's Privacy Policy](https://policies.google.com/privacy) and [How Google uses information from sites or apps that use our services](https://policies.google.com/technologies/partner-sites).

We do not sell your personal data to anyone.

## Children's Privacy

RoadTrip does not knowingly collect information from children under 13. Since the app asks for no email, account or real-world identity, we have no practical way to identify a user's age. Ads, when shown, are not knowingly directed at children. If you're a parent or guardian and believe your child has used the app in a way that concerns you, please contact us using the details below.

## Data Security

Location and journey data are transmitted over encrypted connections to Firebase. As with any online service, no method of transmission or storage can be guaranteed 100% secure, but live location data isn't retained after the journey ends.

## Changes to This Policy

We may update this Privacy Policy from time to time. Changes will be posted on this page with an updated "Last Updated" date.

## Contact Us

If you have questions about this Privacy Policy, contact us at vinod.sigadana.labs@gmail.com.
