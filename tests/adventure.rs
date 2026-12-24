use app::game::*;
use serde_json::json;

fn blueprint() -> Blueprint {
    let mut field = vec![Tile::Floor; SIZE];
    field[START] = Tile::Camp;
    field[START + 1] = Tile::Guard;
    field[START - 1] = Tile::Exit;
    let mut vault = vec![Tile::Floor; SIZE];
    vault[START] = Tile::Camp;
    vault[START + 3] = Tile::Exit;
    let bp: Blueprint = serde_json::from_value(json!({
        "theme": 0, "seed": 1, "classes": ["Scout", "Knight"], "rules": [],
        "regions": [{"name": "Field", "tiles": field}, {"name": "Vault", "tiles": vault}],
        "roster": {"items": [{"name": "Tonic", "effect": "Heal", "strength": 5}]},
        "settings": {"difficulty": 1, "adventure": {
            "passages": [{
                "name": "Vault stair",
                "from": {"region": 0, "at": START - 1},
                "to": {"region": 1, "at": START + 3}
            }],
            "adversaries": [
                {
                    "name": "Watch", "region": 0, "health": 12, "attack": "Charge",
                    "effect": "Strike", "damage": 2, "experience": 10, "supplies": 0
                },
                {
                    "name": "Thorn", "region": 0, "at": START + 1, "health": 14, "attack": "Sting",
                    "effect": "Poison", "damage": 4, "experience": 17, "supplies": 2, "item": 0
                }
            ],
            "abilities": [
                {
                    "name": "Spear", "skill": "Force", "effect": "Assault",
                    "power": 8, "cost": 1, "level": 1, "class": 0
                },
                {
                    "name": "Parry", "skill": "Finesse", "effect": "Riposte",
                    "power": 8, "cost": 1, "level": 1, "class": 1
                }
            ]
        }}
    }))
    .unwrap();
    bp.validate().unwrap();
    bp
}

#[test]
fn abilities_respect_turn_class_cost_and_victory_loot() {
    let bp = blueprint();
    let mut w = World::new(&bp, 0);
    for (uid, class) in [(1, 1), (2, 0)] {
        w.enter(uid, "Fern", class, &bp, 0).unwrap();
        w.act(uid, Action::Interact { at: START + 1 }, &bp, 100).unwrap();
    }
    let view = w.view(1, &bp, 150).unwrap();
    assert_eq!(view["combat"]["enemy"], "Thorn");
    assert_eq!(view["combat"]["hp"], 14);
    assert_eq!(view["combat"]["abilities"].as_array().unwrap().len(), 1);
    assert!(w.act(2, Action::Ability { index: 0 }, &bp, 500).is_err());
    assert!(w.act(1, Action::Ability { index: 0 }, &bp, 600).is_err());
    assert_eq!(w.actors[&1].supplies, 3);
    w.act(1, Action::Ability { index: 1 }, &bp, 1000).unwrap();
    assert_eq!(w.actors[&1].hp, 20);
    assert!(!w.actors[&1].infected);
    assert_eq!(w.actors[&1].supplies, 2);
    w.act(2, Action::Ability { index: 0 }, &bp, 1500).unwrap();
    assert_eq!(w.actors[&2].hp, 16);
    assert!(w.actors[&2].infected);
    w.act(1, Action::Strike, &bp, 2000).unwrap();
    for uid in [1, 2] {
        let actor = &w.actors[&uid];
        assert_eq!(actor.xp, 17);
        assert_eq!(actor.supplies, 4);
        assert_eq!(actor.build.items, vec![0]);
        assert!(w.fight(uid).is_none());
    }
    assert_eq!(w.regions[0].tiles[START + 1], Tile::Floor);
}

#[test]
fn an_unaffordable_action_keeps_the_turn() {
    let mut bp = blueprint();
    bp.settings.adventure.abilities[0].cost = 5;
    let mut w = World::new(&bp, 0);
    w.enter(1, "Ash", 0, &bp, 0).unwrap();
    w.act(1, Action::Interact { at: START + 1 }, &bp, 100).unwrap();
    assert!(w.act(1, Action::Ability { index: 0 }, &bp, 1000).is_err());
    assert_eq!(w.actors[&1].supplies, 3);
    assert_eq!(w.view(1, &bp, 1000).unwrap()["combat"]["hp"], 14);
}

#[test]
fn an_entrance_links_both_ends_without_leaking_remote_coordinates() {
    let bp = blueprint();
    let mut w = World::new(&bp, 0);
    w.enter(1, "Fern", 0, &bp, 0).unwrap();
    assert!(w.act(1, Action::Travel { region: 1 }, &bp, 1000).is_err());
    assert_eq!(w.view(1, &bp, 1000).unwrap()["departures"], json!([]));
    w.act(1, Action::Move { to: START - 1 }, &bp, 1500).unwrap();
    assert_eq!(
        w.view(1, &bp, 1500).unwrap()["departures"],
        json!([{"name":"Vault stair","region":1}])
    );
    w.act(1, Action::Travel { region: 1 }, &bp, 2000).unwrap();
    assert_eq!(w.actors[&1].at, START + 3);
    w.act(1, Action::Travel { region: 0 }, &bp, 2500).unwrap();
    assert_eq!(w.actors[&1].at, START - 1);
}

#[test]
fn reject_dangling_or_ambiguous_world_references() {
    let mut bp = blueprint();
    bp.settings
        .adventure
        .passages
        .push(bp.settings.adventure.passages[0].clone());
    assert!(bp.validate().is_err());
    bp.settings.adventure.passages.pop();
    bp.settings.adventure.passages[0].to.at = SIZE;
    assert!(bp.validate().is_err());
    bp.settings.adventure.passages.clear();
    bp.settings.adventure.abilities[1].talent = Some(0);
    assert!(bp.validate().is_err());
    bp.settings.adventure.abilities.clear();
    bp.settings.adventure.adversaries[1].item = Some(1);
    assert!(bp.validate().is_err());
}
