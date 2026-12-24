import type { Life } from './Society';
type Contact = { id: number; name: string };
type Options = Pick<
    Life,
    | 'allow_local'
    | 'allow_party'
    | 'radio'
    | 'frequency'
    | 'telepathy'
    | 'ooc'
    | 'letters'
    | 'addresses'
    | 'allow_direct'
>;
type Scene = { actor: { party: number | null; region: number }; others: Contact[]; life: Options; global: boolean };
type Room = 'Local' | 'Whisper' | 'Shout' | 'Party' | 'Global' | 'Radio' | 'Telepathy' | 'OutOfCharacter';
export type Channel = Room | { Direct: number } | { Letter: number };
type Audience = { label: string; channel: Channel };

// Keep the intended scope in the selection key. The server only takes the actual channel.
export function audiences({ life, actor, others, global }: Scene) {
    const choices = new Map<string, Audience>();
    const room = (channel: Room, scope?: number, label: string = channel) => {
        choices.set(scope === undefined ? channel : channel + '-' + scope, { label, channel });
    };
    if (life.allow_local) {
        room('Local', actor.region);
        room('Whisper', actor.region);
        room('Shout', actor.region);
    }
    if (life.allow_party && actor.party !== null) room('Party', actor.party);
    if (global) room('Global');
    if (life.radio && life.frequency > 0) room('Radio', life.frequency, 'Radio ' + life.frequency);
    if (life.telepathy && actor.party !== null) room('Telepathy', actor.party);
    if (life.ooc) room('OutOfCharacter', undefined, 'Out of character');
    if (life.letters) {
        for (const { id, name } of [...life.addresses, ...others])
            choices.set('!' + id, { label: 'Letter · ' + name, channel: { Letter: id } });
    }
    if (life.allow_direct) {
        for (const { id, name } of others)
            choices.set('@' + id, { label: 'Direct · ' + name, channel: { Direct: id } });
    }
    return choices;
}
