<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Game architecture
- Keep game rules in a browser-safe module and enforce live actions in row-locked PostgreSQL RPCs; clients never author authoritative live state.
- Never expose the live deck or opponents' hands: only return an actor-filtered snapshot, revealing hands after a round ends.
- Subscribe to room version rows for Realtime and refetch snapshots; version rows contain no private game data.
- Practice mode is isolated in-memory and clearly labeled; live rooms require a verified account.
- Game sounds use one browser-only AudioContext unlocked by a user gesture, with a master mute and limiter; round-result sounds follow the player's team and play only on a playing-to-result transition.
- Pickup notices use visible-hand changes and ephemeral live broadcasts containing only the seat and publicly picked-up card; never append them to chat or persist a pickup history.
- Manage stacked pickup notice lifetimes in a dedicated hook with per-notice timers so later pickups never extend earlier ones.
