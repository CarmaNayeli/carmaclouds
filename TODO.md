# To do

`grep -rnE "TODO|FIXME" packages website supabase` finds the notes in the code.

- **FoundCloud:** test in a real Foundry v13 and v14.
- **Stores:** list the extension on the Chrome Web Store and Edge Add-ons.
- **Sign-up email:** set up an SMTP provider in Supabase (the built-in one sends 2 emails an hour), then decide whether new accounts must confirm their address.
- **Guest sign-ups:** turn on Supabase's CAPTCHA (Cloudflare Turnstile).
- **OwlCloud:** offer Lucky, Halfling Luck, Elven Accuracy, Bardic Inspiration and Wild Magic Surge, as the Roll20 sheet does.
- **OwlCloud:** size the panel to the window instead of a fixed height.
- **Database:** drop the indexes that are still unused after some weeks of traffic (`idx_auth_tokens_owlbear_player_id`, `idx_clouds_characters_platform`, `idx_clouds_character_ir_name`, `idx_clouds_character_ir_updated`).
