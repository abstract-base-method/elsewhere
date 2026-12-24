# Server stewardship

Open the account menu in the top right and choose `Admin`. If your only administrative permission is inviting players, choose `Invitations` instead. Server administrators can also choose `Manage` on any world in the atlas.

## Invite a new account

In `Invitations`, enter the recipient’s email, choose the least powerful role they need and select `Issue invitation`. Copy the code before leaving the page or issuing another invitation. You can’t retrieve it later.

Send the code privately. The recipient must use the same email within 48 hours. Each code works once. Search active invitations by email and choose `Revoke` if a code was exposed. Delegated inviters can invite players and revoke their own pending invitations.

## Change access

In `Accounts`, search by name or account number. Administrators can also search by email. Select a name and check the account number before making any changes.

Use a player account for ordinary play and a creator account for building worlds. Grant DM access in the relevant world. Reserve server administration for people trusted to manage all accounts and games.

In `Role & sessions`, select a role or change `Suspend account`. Enter a reason and choose `Save and revoke sessions`. This signs the account out everywhere. Changing the role or suspending the account also revokes invitations it issued. A role change clears custom permissions and limits.

You cannot change your own account here. A delegate with suspension powers can suspend or restore ordinary players. They cannot see email addresses, change roles or set server policy.

## Set account permissions and limits

Select a non-administrator account and open `Permissions & limits`. Choose `Inherit`, `Allow` or `Deny` for each permission. Inherited permissions follow the server role. Creators can create worlds and moderators can review reports. Every role can use an approved AI connection by default.

Leave a limit empty to use the server setting. Zero stops new allocations. Existing worlds, art and presets remain intact.

- The world limit counts owned worlds. Capacity applies to new worlds and includes the owner.
- Invitation and preset limits count outstanding invitations and active publications.
- Artwork storage counts encoded bytes across all versions uploaded by that account.
- The lower of the account and server AI limits applies over a rolling day.

Check the invitation warning before saving. Unless you explicitly allow invitations, applying a policy revokes that account’s pending codes. Enter a reason and choose `Apply policy and revoke sessions`.

## Review AI usage

Open `AI activity` to review the last 30 days. Search by account, world, provider or purpose. The totals reflect the matching attempts and reported tokens. Shared narration counts against the world owner.

## Inspect the record

`Audit trail` shows the latest 200 entries. Search by account number, action or subject and expand a long entry to see the original record. Keep sensitive information out of reasons. Reversing an intervention adds another event to the history.
