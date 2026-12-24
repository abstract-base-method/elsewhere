use app::game::*;
fn setup() -> (World, Blueprint) {
    let mut tiles = vec![Tile::Floor; SIZE];
    tiles[START] = Tile::Camp;
    tiles[START + 1] = Tile::Guard;
    tiles[START - 1] = Tile::Wall;
    tiles[START - 2] = Tile::Cache;
    let bp = Blueprint {
        roster: RosterRules::default(),
        theme: 0,
        chapters: vec![],
        seed: 1,
        regions: vec![Region {
            elevation: vec![],
            generation: Generation::Authored,
            locked: vec![],
            name: "Camp".into(),
            tiles,
        }],
        settings: Settings::default(),
        rules: vec![],
        intro: "Start".into(),
        enemy: "Rat".into(),
        guide: String::new(),
        objective: "Escape".into(),
        classes: vec!["Scout".into()],
    };
    bp.validate().unwrap();
    let mut world = World::new(&bp, 0);
    for id in 1..=3 {
        world.enter(id, &format!("Player {id}"), 0, &bp, 0).unwrap();
    }
    (world, bp)
}
#[test]
fn walls_filter_memory_and_prevent_teleport() {
    let (mut w, bp) = setup();
    let frame = w.view(1, &bp, 0).unwrap();
    assert_eq!(frame["cells"][START - 1], "Wall");
    assert!(frame["cells"][START - 2].is_null());
    for to in [START - 1, START + 1, 0, usize::MAX] {
        assert!(w.act(1, Action::Move { to }, &bp, 1000).is_err());
    }
    assert_eq!(w.actors[&1].at, START);
}
#[test]
fn encounters_rotate_locally() {
    let (mut w, bp) = setup();
    for id in [1, 2] {
        w.act(id, Action::Interact { at: START + 1 }, &bp, 20).unwrap();
    }
    assert!(w.act(2, Action::Strike, &bp, 1000).is_err());
    w.act(3, Action::Move { to: START + WIDTH }, &bp, 1000).unwrap();
    w.act(1, Action::Strike, &bp, 1000).unwrap();
    assert_eq!(w.view(2, &bp, 1000).unwrap()["combat"]["turn"], true);
    assert!(w.view(3, &bp, 1000).unwrap()["combat"].is_null());
}
#[test]
fn private_messages_and_rolls_stay_private() {
    let (mut w, bp) = setup();
    for id in [1, 2] {
        w.act(id, Action::Party { leader: Some(1) }, &bp, 1).unwrap();
    }
    w.act(
        1,
        Action::Speak {
            channel: Channel::Party,
            text: "Hidden".into(),
        },
        &bp,
        500,
    )
    .unwrap();
    assert!(w.actors[&2].journal[0].contains("Hidden"));
    assert!(!w.view(3, &bp, 500).unwrap().to_string().contains("Hidden"));
    assert!(roll(255, 1000).is_err());
}
#[test]
fn exhausted_turns_and_save_roundtrip() {
    let (mut w, bp) = setup();
    w.act(1, Action::Interact { at: START + 1 }, &bp, 20).unwrap();
    let mut copy: World = serde_json::from_value(serde_json::to_value(w).unwrap()).unwrap();
    copy.tick(&bp, 32_000);
    assert_eq!(copy.actors[&1].hp, 19);
}
#[test]
fn only_witnesses_are_notified_and_safely_logged_out_characters_are_protected() {
    let (mut w, mut bp) = setup();
    bp.settings.pvp = true;
    let before = w.audience(&bp);
    w.act(
        1,
        Action::Roll {
            count: 2,
            faces: 6,
            share: false,
        },
        &bp,
        1000,
    )
    .unwrap();
    assert!(before.changed(&w, &bp, 1).is_empty());
    w.act(1, Action::Move { to: START + WIDTH }, &bp, 2000).unwrap();
    w.act(1, Action::Leave, &bp, 100_000).unwrap();
    assert!(w.present(1, 115_000, &bp));
    assert!(!w.present(1, 131_000, &bp));
    w.act(2, Action::Move { to: START + WIDTH }, &bp, 132_000).unwrap();
    assert!(w.act(2, Action::Duel { target: 1 }, &bp, 133_000).is_err());
}
#[test]
fn five_hundred_characters_can_share_a_region() {
    let (mut world, bp) = setup();
    for id in 4..=500 {
        world.enter(id, &format!("Player {id}"), 0, &bp, 0).unwrap();
    }
    let before = world.audience(&bp);
    world.act(1, Action::Move { to: START + WIDTH }, &bp, 10).unwrap();
    assert_eq!(before.changed(&world, &bp, 1).len(), 499);
}
#[test]
fn a_branch_changes_once_for_every_party() {
    let (_, mut bp) = setup();
    bp.regions[0].tiles[START + 1] = Tile::Beacon;
    bp.settings.difficulty = 1;
    bp.chapters.push(Chapter {
        objective: "The pass".into(),
        contact: "Scout".into(),
        clue: "Go east".into(),
        relic: "Key".into(),
        faction: "Ash".into(),
        choices: vec![Choice {
            label: "Close it".into(),
            outcome: "The gate closes".into(),
            cost: 1,
            faction_change: -2,
            method: Skill::Force,
        }],
    });
    bp.validate().unwrap();
    let mut world = World::new(&bp, 0);
    for id in 1..=2 {
        world.enter(id, "Fern", 0, &bp, 1).unwrap();
    }
    world.regions.push(bp.regions[0].clone());
    world.actors.get_mut(&2).unwrap().region = 1;
    assert!(world.act(2, Action::Interact { at: START + 1 }, &bp, 1).is_err());
    assert!(!world.completed);
    world.actors.get_mut(&2).unwrap().region = 0;
    world.act(1, Action::Resolve { choice: 0 }, &bp, 5).unwrap();
    assert_eq!(world.actors[&1].journey.standing["Ash"], -2);
    assert!(world.act(2, Action::Resolve { choice: 0 }, &bp, 800).is_err());
    assert!(world.completed);
}

fn timed(effect: Effect, condition: Condition) -> Rule {
    Rule {
        when: Trigger::Speak,
        chance: 100,
        min_level: 1,
        text: "Dawn signal".into(),
        effect,
        amount: 7,
        condition,
        recipients: Recipients::Party,
        delay_minutes: 2,
    }
}

#[test]
fn timed_news_survives_a_save_and_only_reaches_the_party_once() {
    let (mut w, mut bp) = setup();
    bp.rules.push(timed(Effect::Broadcast, Condition::Always));
    w.regions[0].tiles[START + 1] = Tile::Guide;
    for id in [1, 2] {
        w.act(id, Action::Party { leader: Some(1) }, &bp, 1).unwrap();
    }
    w.act(1, Action::Interact { at: START + 1 }, &bp, 1000).unwrap();
    let mut w: World = serde_json::from_value(serde_json::to_value(w).unwrap()).unwrap();
    w.tick(&bp, 5900);
    assert!(!w.actors[&2].journal.iter().any(|m| m == "Dawn signal"));
    w.tick(&bp, 6000);
    w.tick(&bp, 10000);
    assert_eq!(w.actors[&2].journal.iter().filter(|m| *m == "Dawn signal").count(), 1);
    assert!(!w.view(3, &bp, 10000).unwrap().to_string().contains("Dawn signal"));
}

#[test]
fn simultaneous_cure_cancels_conditional_damage() {
    let (mut w, mut bp) = setup();
    w.actors.get_mut(&1).unwrap().infected = true;
    bp.rules.push(timed(Effect::Harm, Condition::Infected));
    bp.rules.push(timed(Effect::Cure, Condition::Always));
    w.regions[0].tiles[START + 1] = Tile::Guide;
    w.act(1, Action::Interact { at: START + 1 }, &bp, 1).unwrap();
    w.tick(&bp, 6000);
    assert!(!w.actors[&1].infected);
    assert_eq!(w.actors[&1].hp, 20);
}

#[test]
fn first_arrival_keeps_painted_cells_and_never_resets_a_visited_map() {
    let (_, mut bp) = setup();
    let mut region = bp.regions[0].clone();
    region.generation = Generation::OnArrival;
    region.locked.push(START + 1);
    bp.regions.push(region);
    let mut w = World::new(&bp, 0);
    assert_eq!(w.regions[1].tiles[110], Tile::Floor);
    w.enter(1, "Fern", 0, &bp, 1).unwrap();
    w.place(1, 80, Tile::Ruin).unwrap();
    w.act(1, Action::Travel { region: 1 }, &bp, 200).unwrap();
    assert_eq!(w.regions[1].tiles[START + 1], Tile::Guard);
    assert_eq!(w.regions[1].tiles[80], Tile::Ruin);
    assert_eq!(w.regions[1].tiles[110], Tile::Beacon);
    w.place(1, 110, Tile::Floor).unwrap();
    let mut restored: World = serde_json::from_value(serde_json::to_value(w).unwrap()).unwrap();
    restored.act(1, Action::Travel { region: 0 }, &bp, 500).unwrap();
    restored.act(1, Action::Travel { region: 1 }, &bp, 900).unwrap();
    assert_eq!(restored.regions[1].tiles[110], Tile::Floor);
    assert_eq!(
        restored.view(1, &bp, 900).unwrap()["visited"],
        serde_json::json!([0, 1])
    );
}

#[test]
fn hills_and_stealth_block_observation_and_targeting() {
    let (mut w, mut bp) = setup();
    w.regions[0].elevation = vec![0; SIZE];
    w.regions[0].elevation[START + WIDTH] = 2;
    w.actors.get_mut(&2).unwrap().at = START + 2 * WIDTH;
    assert!(!w.can_identify(1, 2, &bp, 0));
    w.regions[0].elevation.clear();
    assert!(w.can_identify(1, 2, &bp, 0));
    w.act(
        2,
        Action::Tactic {
            order: Tactic::Sneak(true),
        },
        &bp,
        100,
    )
    .unwrap();
    assert!(!w.can_identify(1, 2, &bp, 200));
    assert_eq!(w.view(1, &bp, 200).unwrap()["others"].as_array().unwrap().len(), 1);
    w.actors.get_mut(&1).unwrap().stance.alert_until = 400;
    assert!(w.can_identify(1, 2, &bp, 300));
    assert!(!w.can_identify(1, 2, &bp, 500));
    bp.regions[0].elevation = vec![40; SIZE];
    assert!(bp.validate().is_err());
}
#[test]
fn consent_and_supplies_are_separately_guarded() {
    let (mut w, mut bp) = setup();
    bp.settings.tactics.theft = true;
    for id in 1..=2 {
        w.actors.get_mut(&id).unwrap().at = START + WIDTH;
    }
    let steal = || Action::Tactic {
        order: Tactic::Steal(2),
    };
    assert!(w.act(1, steal(), &bp, 100).is_err());
    for id in 1..=2 {
        w.act(
            id,
            Action::Tactic {
                order: Tactic::Consent(true),
            },
            &bp,
            500,
        )
        .unwrap();
    }
    w.act(1, steal(), &bp, 1000).unwrap();
    assert_eq!(w.actors[&1].supplies, 4);
    assert_eq!(w.actors[&2].supplies, 2);
    assert_eq!(w.actors[&1].reputation, -1);
    assert!(w.act(1, Action::Duel { target: 2 }, &bp, 4000).is_err());
}
#[test]
fn an_absent_combatant_gets_grace_before_retreat() {
    let (mut w, mut bp) = setup();
    bp.settings.tactics.timeout = Timeout::Retreat;
    bp.settings.tactics.grace = 10;
    w.act(1, Action::Interact { at: START + 1 }, &bp, 100).unwrap();
    w.act(2, Action::Heartbeat, &bp, 36000).unwrap();
    w.tick(&bp, 36000);
    assert!(w.fight(1).is_some());
    w.tick(&bp, 41000);
    assert!(w.fight(1).is_none());
    assert_eq!(w.actors[&1].supplies, 2);
}
#[test]
fn practice_rolls_respect_party_boundaries_and_do_not_change_authored_checks() {
    let (mut w, bp) = setup();
    for id in 1..=2 {
        w.act(id, Action::Party { leader: Some(1) }, &bp, 1).unwrap();
    }
    let make_roll = |share| Action::Cast {
        check: Check::Combined,
        dice: DiceRules {
            modifier: -1,
            threshold: Some(3),
            ..Default::default()
        },
        share,
    };
    w.act(1, make_roll(false), &bp, 500).unwrap();
    assert!(w.actors[&1].journal[0].contains("2d6 + 1d8"));
    assert!(!w.actors[&2].journal[0].contains("Practice roll"));
    w.act(1, make_roll(true), &bp, 1000).unwrap();
    assert!(w.actors[&2].journal[0].contains("Practice roll"));
    assert!(!w.view(3, &bp, 1000).unwrap().to_string().contains("Practice roll"));
    assert_eq!(bp.settings.dice.modifier, 0);
}

#[test]
fn hidden_moves_do_not_invalidate_distant_strangers() {
    let (mut w, bp) = setup();
    w.actors.get_mut(&1).unwrap().at = START + 2 * WIDTH;
    w.actors.get_mut(&1).unwrap().stance.hidden = true;
    let before = w.audience(&bp);
    w.act(1, Action::Move { to: START + 3 * WIDTH }, &bp, 500).unwrap();
    assert!(!before.changed(&w, &bp, 1).contains(&2));
}

#[test]
fn disabling_terrain_recall_preserves_visited_regions() {
    let (mut w, mut bp) = setup();
    bp.settings.tactics.memory = false;
    w.actors.get_mut(&1).unwrap().memory.clear();
    w.observe(1, &bp);
    let view = w.view(1, &bp, 0).unwrap();
    assert_eq!(view["visited"], serde_json::json!([0]));
    assert!(view["cells"][START - 2].is_null());
}

#[test]
fn restoring_a_snapshot_preserves_current_blocks_and_conversation_privacy() {
    let (mut w, bp) = setup();
    for id in [1, 2] {
        w.act(id, Action::Party { leader: Some(1) }, &bp, 10).unwrap();
    }
    w.restore_access(vec![2]);
    assert_eq!(w.actors[&2].party, None);
    assert!(!w.can_identify(1, 2, &bp, 100));
    w.act(
        1,
        Action::Speak {
            channel: Channel::Global,
            text: "Hidden during block".into(),
        },
        &bp,
        1000,
    )
    .unwrap();
    w.set_blocked(2, false);
    assert!(
        !w.view(2, &bp, 2000)
            .unwrap()
            .to_string()
            .contains("Hidden during block")
    );
}

#[test]
fn rule_levels_follow_the_authored_progression_cap() {
    let (_, mut bp) = setup();
    bp.roster.level_cap = 24;
    bp.rules.push(
        serde_json::from_value(serde_json::json!({
            "when":"Rest", "effect":"Heal", "min_level":24, "amount":5, "chance":100
        }))
        .unwrap(),
    );
    bp.validate().unwrap();
    bp.roster.level_cap = 23;
    assert!(bp.validate().is_err());
}
