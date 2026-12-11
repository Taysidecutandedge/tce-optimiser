# Door Builder (test page, not live)

`page-door-builder-v0.3-CODE-BLOCK.txt` is the whole page: paste it into one Squarespace **Code** block.

## Putting it up hidden
1. Squarespace > Pages > **Not linked** > add a blank page, e.g. "Door builder test", slug `/door-builder-test`.
2. Page settings: tick **Hide page from search results**; optionally set a page password.
3. Add a Code block, paste the file, save. Nothing links to it, so only people with the address see it.

## How an order travels
Door Builder > **Send order to us** > `/submit-cutlist` (same hand-over the Cabinet Builder uses) > `tce-cutlist-intake` > `tce_jobs`.
- Each door is its own cutlist row in `MR MDF 22mm (to paint)`, labelled `P3 C2 Door — Classic Shaker …`.
- The order also carries a `tce-cabinet-job` (one "cabinet" per order line, doors only) with `test: true` and a `doorOrder` list.
- The CNC page reads that job: each door's `doorStyle` names a style on the **Door styles** tab, so the right pockets and flip files are made, and doors with hinge holes get Blum cups from the fixings rules.

## Adding a style
Add an entry to `TDB_STYLES` at the top of the file (fields explained there) and re-paste. No other code changes.
- `status: "soon"` shows it greyed as coming soon. `"live"` / `"test"` makes it orderable.
- Only make a style orderable once the CNC page can machine it: `cncStyle` must match a style name on the Door styles tab exactly (or be `""` for a plain slab).
- Frame styles (any frame width) machine today. Grooved, fluted and T&G-panel styles draw on the website but need a new CNC pass and a gadget update before they can be sold.

## Going live later
Remove the red `tdbTest` banner (that also stops orders being tagged as tests), set prices, link the page.

## v0.2 (review fixes)
- Hidden `<div>` after the last `</script>` so a stripped trailing tag can't kill the script (cutlist page rule).
- All non-ASCII characters escaped, so dashes and quotes can't turn into garbage if the page encoding slips.
- Preview no longer throws console errors while a size is half typed.
- Note: the `/submit-cutlist` header script replaces the job name with the customer's ref, so the "TEST door order" name doesn't survive. The job keeps `test: true` and `source: "door builder v0.2"`; put TEST in the reference when test ordering.

## v0.3 (handleless pulls)
- Each order line can have a handleless pull: Finger notch, J-pull or Chamfer pull, on the top, bottom or side (away from the hinges) edge. Drawer fronts can't take the side.
- Sends `pull` and `pullEdge` on each part of the tce-cabinet-job (names must match the CNC page's Door styles tab > Handleless pulls), and in `doorOrder`. Sizes are placeholders until the bits are bought.
- A side pull needs a hinge side, so the CNC page knows which edge is "away from the hinges".
