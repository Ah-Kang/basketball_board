# Profile Preferences

## Deployment

Existing Supabase projects must run `supabase/profile-preferences.sql` in the SQL
Editor before deploying this change. For a new project, `supabase/members.sql`
includes the column. No existing profiles or activities are deleted. Preferences
inherit the existing private profile access rules: API requests use the authenticated
user ID, never a client-provided owner ID.

## Flow

Successful signup opens a three-step profile dialog. Users may skip without saving
and return through My > personalized recommendation settings or profile editing.
The final submit sends the complete profile to `/api/me/profile`; the dialog only
closes on success. Regular profile edits that omit preferences preserve them.

`profiles.preferences` contains `regions` (up to 20 province/city pairs), `types`,
`days` (Sunday 0 through Saturday 6), `times`, and `completed`. All selected options
are validated server-side. Nickname is required; other choices are optional.
Empty preference lists mean no restriction for that dimension.

## Recommendations

- Completed preferences activate the personalized home tab. Other discovery tabs
  remain available with their existing conditions.
- Only upcoming games that are not closed or cancelled are eligible.
- Region, game type, weekday, and start-time preferences are combined with AND;
  multiple selections within a dimension are combined with OR.
- Morning is 06:00-11:59, afternoon 12:00-17:59, and evening/overnight 18:00-05:59.
  Weekdays use the game's Korean calendar date, including overnight starts.
- Unknown locations or times cannot satisfy a specific location or time preference.
- Explicit beginner-friendly descriptions rank first for beginner/recreational
  profiles. Position is stored but not inferred from titles or used to invent openings.
- Court suggestions are grouped from the matching games' known venues, not invented
  facilities. Existing illustrative court photos remain labelled as examples.
- A manually chosen home region overrides saved regions, but not other preferences.
- No matching results show an empty state; constraints are not silently relaxed.
- Preferences are private account data stored in Supabase. Bookmarks and display
  theme remain browser-local; optional click analytics retains its separate consent.

## Verification

`node --test scripts/preferences.test.js scripts/members.test.js`

Browser checks should cover signup, skipping, saving, reopening after reload,
cross-province choices, empty recommendations, auth changes, save errors, and
light/dark layouts at mobile and desktop sizes.
