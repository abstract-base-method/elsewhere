use super::super::games::{Game, now, valid};

// Interpretation only suggests text. Keep the current location and identities
// mentioned by the requester on the server, never in the provider request.
#[derive(PartialEq)]
pub(super) struct Interpretation {
    position: (usize, usize),
    party: Option<u64>,
    named: Vec<Subject>,
}

#[derive(PartialEq)]
struct Subject {
    name: String,
    id: u64,
    resident: bool,
}

fn mentions(request: &str, argument: &str) -> bool {
    if argument.is_empty() {
        return false;
    }
    request.match_indices(argument).any(|(at, _)| {
        !request[..at].ends_with(char::is_alphanumeric)
            && !request[at + argument.len()..].starts_with(char::is_alphanumeric)
    })
}

impl Interpretation {
    pub(super) fn capture(g: &Game, id: u64, request: &str) -> laravel::Result<Self> {
        let actor = g.world.actors.get(&id).ok_or_else(|| laravel::abort(409))?;
        let view = valid(g.world.view(id, &g.blueprint, now()))?;
        let request = request.to_lowercase();
        let mut named = Vec::new();
        for (resident, people) in [(false, &view["others"]), (true, &view["life"]["residents"])] {
            for person in people.as_array().into_iter().flatten() {
                let (Some(id), Some(name)) = (person["id"].as_u64(), person["name"].as_str()) else {
                    continue;
                };
                let name = name.to_lowercase();
                if name.chars().any(char::is_alphabetic) && mentions(&request, &name) {
                    named.push(Subject { id, name, resident });
                }
            }
        }
        Ok(Self {
            position: (actor.region, actor.at),
            party: actor.party,
            named,
        })
    }

    pub(super) fn accepts(&self, request: &str, reply: &str) -> bool {
        if reply.len() > 200 || reply.contains(';') || reply.chars().any(char::is_control) {
            return false;
        }
        let request = request.to_lowercase();
        let command = reply.trim().to_lowercase();
        let command = command.strip_prefix('/').unwrap_or(&command);
        match command {
            "north" | "south" | "east" | "west" | "rest" | "treat" | "defend" | "strike" | "flee" | "unfollow"
            | "party create" | "party leave" | "craft" | "research" | "disguise" | "sneak" | "reveal" | "search" => {
                return true;
            }
            "follow" => {
                let bare = request.trim().trim_end_matches(['.', '!', '?']);
                return self.party.is_some()
                    && self.named.is_empty()
                    && (bare == "follow" || bare.ends_with(" leader"));
            }
            _ => {}
        }
        let (verb, argument) = if let Some(name) = command.strip_prefix("party join ") {
            ("party join", name)
        } else if let Some(parts) = command.split_once(' ') {
            parts
        } else {
            return false;
        };
        match verb {
            "talk" | "gift" | "challenge" | "party join" | "revive" | "follow" => {
                let [person] = self.named.as_slice() else { return false };
                person.name == argument
                    && person.resident == matches!(verb, "talk" | "gift" | "challenge")
                    && (verb != "follow" || self.party == Some(person.id))
            }
            "train" => matches!(argument, "force" | "finesse" | "insight"),
            "formation" => matches!(argument, "trail" | "left" | "right" | "rear"),
            "inspect" | "interact" => {
                matches!(argument, "here" | "north" | "south" | "west" | "east") || mentions(&request, argument)
            }
            "ability" | "choose" | "travel" | "roll" | "tune" | "language" => mentions(&request, argument),
            _ => false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Interpretation, Subject, mentions};

    #[test]
    fn suggestions_require_the_requested_role_and_an_unambiguous_name() {
        let mut scene = Interpretation {
            position: (0, 98),
            party: Some(9),
            named: vec![Subject {
                name: "ada".into(),
                id: 7,
                resident: true,
            }],
        };
        assert!(mentions("please meet ada.", "ada"));
        assert!(!mentions("please meet adam.", "ada"));
        assert!(scene.accepts("talk to Ada", "talk Ada"));
        for reply in [
            "revive Ada",
            "party join Ada",
            "follow Ada",
            "gift Adam",
            "talk 7",
            "give Ada",
        ] {
            assert!(!scene.accepts("talk to Ada", reply));
        }
        scene.named.push(Subject {
            name: "ada".into(),
            id: 9,
            resident: false,
        });
        assert!(!scene.accepts("talk to Ada", "talk Ada"));
        scene.named.clear();
        assert!(scene.accepts("Follow my leader", "follow"));
        assert!(!scene.accepts("Follow someone else", "follow"));
        assert!(scene.accepts("Please choose 2.", "choose 2"));
        assert!(!scene.accepts("Please choose 12.", "choose 2"));
        for reply in [
            "speak hello",
            "chat hello",
            "strike\nrest",
            "steal Ada",
            "consent",
            "delegate Ada",
            "duel Ada",
        ] {
            assert!(!scene.accepts(reply, reply));
        }
    }
}
