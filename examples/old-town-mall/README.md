# Old Town Mall

An Experience with one scene, [scenes/old-town-mall.json](scenes/old-town-mall.json), that places one Site, the Old
Town Mall in Winchester, Virginia, with its ground and map showing and its empty plots cleared. Its
[lockfile](assets.lock.json) pins version 1 of that Site, and the Site version,
[assets/d6768715….json](assets/d67687159e7f7795cd5731ef195bdb620b5adc5f440f260308e4b2b9bc96640e.json), pins the
courthouse's round, the ground and the map. Studio saved it from the local Studio's site `01m77zab9bfycb3fymszg61s8s` on
7 December 2026 (`php artisan sites:version`). Each plot's height and the map buildings it hides are worked out with the
Site editor's own rules, so they match what the editor shows.

- The Site has 130 plots. One holds a project, the Frederick County Courthouse; the other 129 are empty. Between them
  they hide 87 of the map's buildings. With `empty_plots` set to `map`, only the courthouse's, map building 2749, would
  stay hidden.
- Each plot stands at the level Studio cuts its pad at, from −0.784 m to 2.804 m. The courthouse's is 1.268 m.
- The courthouse's plot shows the model at all of the most that fits it, so its scale is 1.2234: the plot is 17.5 m
  by 30.5 m and the model 13.9 m by 24.93 m, and its depth fills the plot first.
- The Site had no start view, so `mall` puts visitors on North Loudoun Street's centerline level with the courthouse,
  facing it, and `overlook` is a view from above.

The Site version is here so the example can be read whole. In a real Experience `assets/` isn't in git, and the
courthouse's GLBs, the ground and the map sit beside it, each named by its hash. Here they're copied in from a Studio by
`node scripts/collect-assets.mjs <Studio's storage/app/public/assets> examples/old-town-mall`, which checks each one's
hash, and the dev page opens the example by default.
