# Google Photorealistic 3D Tiles: rules for our Photoreal 3D view

Checked 2026-12-17. Google's developer pages showed "Last updated 2026-12-14 UTC" unless a date is given below.

## Verdict

Nothing blocks the view. We must:

1. Show the Google Maps logo (or the text "Google Maps" where space is tight) and one live line of data credits, built from the tiles on screen, sorted by how often each appears, at the bottom of the view.
2. Say in the UI which parts are ours (plot, design, envelope) and which are Google's.
3. Keep Google tiles out of any view that also shows a non-Google map (our MapLibre basemap). The Photoreal view is a separate full-screen view for this reason.
4. Never cache tiles ourselves: no service worker or proxy caching of `tile.googleapis.com`, no saved tiles for offline use. Normal browser HTTP caching is fine.
5. Use the ground raycast only to seat our model visually. Never store it, show it as a number or feed it into the rules maths.
6. Turn on billing, enable the Map Tiles API, restrict the key to that API and to our sites, and set a daily quota cap.

## 1. Logo and credits

- Policies, https://developers.google.com/maps/documentation/tile/policies: "Attribution should take the form of the Google Maps logo whenever possible. In cases where space is limited, the text Google Maps is acceptable." Logo at least 16 dp tall, 10 dp clear space left, right and top, 5 dp below, not modified, outlined version on busy backgrounds, accessible name "Google Maps". No other logo may overlap it or the data credits.
- Same page: "For Photorealistic 3D Tiles, attribution data is returned in each tile request. You must aggregate, sort, and display in a line, all attributions for displayed tiles; usually along the bottom of the rendering." The text comes from each tile's glTF `asset.copyright`.
- Renderer guide, https://developers.google.com/maps/documentation/tile/create-renderer: "Separate multiple copyright sources with a semicolon." "Sort the information based on the number of occurrences."
- Usage and billing, https://developers.google.com/maps/documentation/tile/usage-and-billing: the credit must be the live string from the API, "not hardcoded text", and "kept visible on-screen".
- 3d-tiles-renderer 0.5.5 already does the counting and sorting: `GoogleCloudAuthPlugin` counts the `asset.copyright` of visible tiles and `getAttributions()` returns them most frequent first, joined with "; ".

## 2. Caching

- Policies page: "you must not pre-fetch, index, store, or cache any Content except under the limited conditions stated in the terms." Clients must respect `max-age`, `stale-while-revalidate`, `must-revalidate` and `private`. Offline use is not allowed.
- Platform terms 3.2.3(b), https://cloud.google.com/maps-platform/terms (last modified 2026-08-26): no caching except as the service terms allow. The service terms (https://cloud.google.com/maps-platform/terms/maps-service-terms, last modified 2026-12-16) have no Map Tiles section, so there is no extra allowance.
- Sessions, https://developers.google.com/maps/documentation/tile/3d-tiles: "The renderer can make at least three hours of tile requests from a single root tileset request." We let the library refresh the session token.

## 3. Our own 3D on top

- Policies page: "You may overlay your own 3D objects on Photorealistic 3D Tiles as long as the 3D objects aren't extracted, traced, or otherwise derived by hand or machine from Photorealistic 3D Tiles."
- Our plot, floors and envelope come from the user's drawing and our rules engine, so this is allowed.

## 4. Mixing with other maps

- Platform terms 3.2.3(e) forbid using Google Maps Core Services "with or near a non-Google Map". Map Tiles API is a Core Service (https://cloud.google.com/maps-platform/terms/maps-services, last modified 2026-10-28).
- The tiles policy allows our own data in the scene, but "you must clearly state in your UI attribution string or user flow which part of the scene originates from Google Maps data", and our credits must not cover Google's.
- So the Photoreal view replaces the MapLibre map while open. Switching between the two views is not addressed by the official text; we keep them as separate full-screen views and never draw both at once.

## 5. Price and free quota

- Pricing, https://developers.google.com/maps/billing-and-pricing/pricing (last updated 2026-12-15): "Map Tiles API: Photorealistic 3D Tiles" is an Enterprise SKU with 1,000 free requests a month. Then per 1,000: USD 6.00 up to 100K, 5.10 to 500K, 4.20 to 1M, 3.30 to 5M, 2.40 above.
- Usage and billing page: "Only root tileset requests are billed; subsequent tile requests made by the renderer are not charged." One open of the view is one billed request. Limits: 10,000 root requests a day, 12,000 tile requests a minute.
- For a take-home demo, 1,000 opens a month is enough. A daily quota cap in the Cloud console stops surprise bills.

## 6. Other checks

- Billing must be on and the Map Tiles API enabled (usage and billing page).
- Key restriction: the security guide (https://developers.google.com/maps/api-security-best-practices) lists Map Tiles API with web services. We could not confirm from the docs that an HTTP referrer restriction works for it. Test with the referrer restriction on (plotline.sushank.dev and localhost). If it fails, keep the API restriction and a tight daily quota.
- Thailand is not a prohibited territory (https://cloud.google.com/maps-platform/terms/maps-prohibited-territories). The EEA terms do not apply to us.
- Bangkok 3D coverage: not confirmed from the coverage page (an embedded map). Check in the app once the key is set.
- Ground height: the policies forbid "Geodata extraction" and other non-display uses. A raycast that only places our model on the visible ground is display. The view never stores or shows that height and the engine never sees it.

## How the view follows these rules

- Full-screen view of Google tiles and our geometry only, no MapLibre basemap behind it.
- Bottom bar: "Google Maps" mark plus the live sorted credit line from the tiles, always on screen while tiles show, plus a separate line saying the plot, design and envelope are drawn by Plotline.
- No key: a panel explains the view needs a Google Maps key, and no request goes to Google.
- Ground: rays cast down over the plot each time tiles finish loading; the lowest hit seats the model. The user can nudge it up or down. The value lives only in the open view.
