use app::game::*;
fn setup() -> (World, Blueprint) {
    let mut tiles = vec![Tile::Floor; SIZE];
    tiles[START] = Tile::Camp;
    tiles[START + 1] = Tile::Guard;
    tiles[START - 1] = Tile::Wall;
    tiles[START - 2] = Tile::Cache;
    let bp = Blueprint {
        theme: 0,
        seed: 1,
        regions: vec![Region {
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
