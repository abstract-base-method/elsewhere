# Server stewardship

Open `Admin` to review accounts, outstanding invitations and recent administrative actions. An administrator can also manage every world from the atlas.

## Invite a new account

Enter the recipient's email, choose the smallest role they need and issue an invitation. Deliver the code privately. A code is bound to that email and can be used once. Revoke it if you suspect it was exposed.

## Change access

Use a player account for ordinary play and a creator account for publishing worlds. Grant DM access inside the relevant world. Reserve server administration for people trusted to manage all accounts and games.

For an account change, include a short reason and choose `Save and revoke sessions`. Suspend access if the account may be compromised. You cannot change your own account here.

## Inspect the record

The audit trail shows the latest two hundred entries. Check actor, action, subject and time. Keep sensitive content out of reasons. Reversing an intervention adds another event to the history.

## Set account permissions and limits

Open `Permissions and limits` for another account. Choose `Inherit`, `Allow` or `Deny` for each permission. Creators can create worlds and moderators can review reports. Every role can use an approved AI connection by default. Administrators retain full access.

Grant player suspension powers to a trusted steward. They can suspend or restore ordinary players, with no access to email addresses, role changes or server policy. A delegated inviter can issue player invitations and revoke their own pending codes. A separate permission lets a builder publish artwork across the server.

Enter a reason and choose `Apply policy and revoke sessions`. Changing a role later clears the account's custom policy. Leave a quota empty to use the server setting. A zero stops new allocations. Existing worlds, art and presets remain intact.

- The world limit counts owned worlds. A capacity limit applies when a new world is created and includes its owner.
- Invitation and preset limits count outstanding invitations and active publications.
- Artwork storage counts encoded bytes across all versions uploaded by that account.
- The lower of the account and server AI limits applies over a rolling day. The usage table shows requests and reported tokens over the last 30 days, grouped by account, world, purpose and connection type. A world narration request counts against its owner.
