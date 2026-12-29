# Rivers State polling-unit coordinates

This dataset contains **6,776 coordinate records** from a public extraction of the
INEC Continuous Voter Registration (CVR) polling-unit locator. The source
register contains 6,866 Rivers State polling units; INEC returned no coordinate
for 90 of them.

## Source and attribution

- Source project: https://github.com/kcemenike/find-my-polling-unit
- Source README: https://github.com/kcemenike/find-my-polling-unit/blob/9800e98c9d8d19839db334509cec3a84b652f403/README.md
- Pinned source commit: `9800e98c9d8d19839db334509cec3a84b652f403`
- Source files: `inec_scraped/state_33_rivers.json` and
  `inec_scraped/state_33_rivers_coords.json`
- Source snapshot commit date: 2026-12-23

The source project's README states that the coordinates are taken from the INEC
CVR portal and keyed by INEC's internal polling-unit IDs. VoteWatch retains the
source INEC ID in this CSV for traceability. This is a community-maintained
extraction, not a live INEC API feed; coordinate coverage and current site
assignments should be rechecked against INEC when possible.

## Matching and safety

The `code` column uses VoteWatch's existing Rivers code format
`32/LGA/WARD/POLLING-UNIT`. The coordinate importer matches the full code
exactly and checks the LGA and registered ward relationship before writing.
It does not create polling units, alter existing codes, infer coordinates, or
assign LGA/ward centroids.

The 90 records for which the source has null coordinates are intentionally
omitted. They remain available through VoteWatch's manual polling-unit search.
