use app::game::*;
use serde_json::json;

fn setup(overrides: serde_json::Value) -> (World, Blueprint) {
    let mut tiles = vec![Tile::Floor; SIZE];
    tiles[START] = Tile::Camp;
    tiles[START - WIDTH] = Tile::Gate;
    let regions = ["Vale", "Highland", "Sea"].map(|name| json!({"name":name,"tiles":tiles}));
    let bp: Blueprint = serde_json::from_value(json!({
        "regions":regions,
        "theme":0,"seed":0,"classes":["Pilot","Medic"],"rules":[],
        "settings":{"difficulty":1,"clock_rate":60,"living":overrides}
    }))
    .unwrap();
    bp.validate().unwrap();
    let mut world = World::new(&bp, 0);
    for (id, name, class) in [(1, "Pat", 0), (2, "Sam", 1), (3, "Kit", 0)] {
        world.enter(id, name, class, &bp, 0).unwrap();
    }
    (world, bp)
}
fn order(order: Order) -> Action {
    Action::Living { order }
}
fn talk(resident: usize) -> Action {
    order(Order::Talk { resident })
}
fn say(channel: Channel) -> Action {
    Action::Speak {
        channel,
        text: "cipher roses".into(),
    }
}
fn resident(name: &str, region: usize) -> serde_json::Value {
    json!({"name":name,"region":region,"faction":"Crew","greeting":"Safe winds","routine":"Day",
        "home":99,"work":101,"sight":4,"important":false})
}
#[test]
fn letters_arrive_only_for_recipient_and_language_filters_speech() {
    let (mut w, bp) = setup(json!({"letters":true,"letter_minutes":2,"languages":["Solar","Lunar"],"radio":true}));
    w.act(1, say(Channel::Letter(3)), &bp, 0).unwrap();
    w.tick(&bp, 1900);
    assert!(!w.view(3, &bp, 1900).unwrap().to_string().contains("cipher roses"));
    w.tick(&bp, 2000);
    assert!(w.actors[&3].journal[0].contains("cipher roses"));
    assert!(!w.view(2, &bp, 2000).unwrap().to_string().contains("cipher roses"));
    for id in [1, 2] {
        w.act(id, order(Order::Tune { frequency: 3 }), &bp, 2100).unwrap();
    }
    w.act(1, say(Channel::Radio), &bp, 2500).unwrap();
    assert!(w.actors[&2].journal[0].contains("Unfamiliar language"));
    assert!(!w.view(2, &bp, 2500).unwrap().to_string().contains("cipher roses"));
    assert!(!w.actors[&3].journal[0].contains("Radio"));
    w.act(2, order(Order::Begin { task: Task::Research }), &bp, 2750)
        .unwrap();
    w.tick(&bp, 18_000);
    w.act(1, say(Channel::Radio), &bp, 18_100).unwrap();
    assert!(w.actors[&2].journal[0].contains("cipher roses"));
}
#[test]
fn distant_residents_obey_priorities_and_visible_movements_invalidate_views() {
    let (mut w, bp) =
        setup(json!({"residents":[resident("East",0),resident("Neighbor",1),resident("Remote",2)],"priorities":[2]}));
    let before = w.audience(&bp);
    w.tick(&bp, 5000);
    assert!(before.changed(&w, &bp, 1).contains(&2));
    let frame = w.view(1, &bp, 5000).unwrap();
    assert_eq!(frame["life"]["residents"][0]["at"], 100);
    assert!(!frame.to_string().contains("Remote"));
    assert!(w.act(1, talk(2), &bp, 5200).is_err());
    w.direct(0, Directive::Home, Some("The lamp is lit".into())).unwrap();
    w.tick(&bp, 10000);
    w.act(1, talk(0), &bp, 10000).unwrap();
    assert!(w.actors[&1].journal[0].contains("lamp is lit"));
    let state = serde_json::to_value(&w).unwrap();
    assert_eq!(state["ecology"]["minds"][1]["at"], 99);
    assert_eq!(state["ecology"]["minds"][2]["at"], 101);
}
#[test]
fn masked_witness_report_travels_within_one_faction_after_delay() {
    let (mut w, bp) =
        setup(json!({"residents":[resident("East",0),resident("Far",1)],"rumor_hours":1,"disguise":true}));
    w.act(1, order(Order::Disguise), &bp, 20).unwrap();
    w.act(1, Action::Interact { at: START - WIDTH }, &bp, 250).unwrap();
    assert!(w.actors[&1].journey.standing.is_empty());
    w.act(2, Action::Travel { region: 1 }, &bp, 260).unwrap();
    w.act(2, talk(1), &bp, 1400).unwrap();
    assert!(!w.actors[&2].journal[0].contains("Rumor"));
    w.direct(1, Directive::Home, None).unwrap();
    w.tick(&bp, 60_000);
    w.act(2, talk(1), &bp, 60_100).unwrap();
    let report = &w.actors[&2].journal[0];
    assert!(report.contains("masked traveler") && !report.contains("Pat"));
}
#[test]
fn camp_orders_cancel_on_movement_or_finish_once_across_reload() {
    let (mut w, bp) = setup(json!({}));
    for id in [1, 2] {
        w.act(id, order(Order::Begin { task: Task::Craft }), &bp, 0).unwrap();
    }
    w.act(1, Action::Move { to: 99 }, &bp, 200).unwrap();
    let mut w: World = serde_json::from_value(serde_json::to_value(w).unwrap()).unwrap();
    w.tick(&bp, 60_000);
    w.tick(&bp, 80_000);
    assert_eq!(w.actors[&1].supplies, 3);
    assert_eq!(w.actors[&2].supplies, 5);
}
#[test]
fn party_skip_needs_unanimity_and_leaves_outsiders_time_untouched() {
    let (mut w, bp) = setup(json!({"expedition_skip":true}));
    let time = w.time;
    for id in [1, 2] {
        w.act(id, Action::Party { leader: Some(1) }, &bp, 0).unwrap();
    }
    for id in [1, 2, 3] {
        w.act(id, order(Order::Begin { task: Task::Craft }), &bp, 200).unwrap();
    }
    w.act(1, order(Order::Vote), &bp, 400).unwrap();
    assert_eq!(w.actors[&1].supplies, 3);
    w.act(2, order(Order::Vote), &bp, 500).unwrap();
    assert_eq!(w.time, time);
    assert_eq!(w.actors[&1].supplies, 4);
    assert_eq!(w.actors[&2].supplies, 4);
    assert_eq!(w.actors[&3].supplies, 3);
    assert_eq!(w.actors[&3].personal.work.len(), 1);
}
#[test]
fn quests_are_personal_or_shared_and_reward_once() {
    let quest = |shared| json!({"title":"Lamp","shared":shared,"region":0,"first":"Speak","final_step":"Speak","ending":"Lit","reward":3});
    let (mut w, bp) = setup(json!({"residents":[resident("Pip",0)],"errands":[quest(true),quest(false)]}));
    w.act(1, talk(0), &bp, 100).unwrap();
    let state = w.view(2, &bp, 100).unwrap();
    assert_eq!(state["life"]["errands"][0]["stage"], 1);
    assert_eq!(state["life"]["errands"][1]["stage"], 0);
    w.act(2, talk(0), &bp, 2000).unwrap();
    assert_eq!(w.actors[&2].xp, 3);
    w.act(1, talk(0), &bp, 4000).unwrap();
    w.act(1, talk(0), &bp, 6000).unwrap();
    assert_eq!(w.actors[&1].xp, 3);
}

#[test]
fn a_failed_unlock_still_allows_the_gate_ending_after_defeating_its_sentry() {
    let (mut w, mut bp) = setup(json!({"errands":[{
        "title":"Relight the beacon","shared":false,"region":0,"first":"Open",
        "final_step":"Finish","ending":"The harbor shines again.","reward":3
    }]}));
    let gate = START - WIDTH;
    let beacon = gate - WIDTH;
    w.regions[0].tiles[beacon] = Tile::Beacon;
    bp.settings.dice.threshold = Some(100);
    w.act(1, Action::Interact { at: gate }, &bp, 0).unwrap();
    assert_eq!(w.regions[0].tiles[gate], Tile::Gate);
    assert_eq!(w.view(1, &bp, 0).unwrap()["life"]["errands"][0]["stage"], 0);

    for turn in 1..=6 {
        w.act(1, Action::Strike, &bp, turn * 1000).unwrap();
    }
    w.act(1, Action::Move { to: gate }, &bp, 7000).unwrap();
    w.act(1, Action::Interact { at: beacon }, &bp, 8000).unwrap();
    assert!(w.completed);
    assert!(
        w.actors[&1]
            .journal
            .iter()
            .any(|line| line.contains("The harbor shines again."))
    );
}

#[test]
fn breaching_the_gate_completes_the_shared_route_and_opens_the_cache_once() {
    let (mut w, mut bp) = setup(json!({"errands":[{
        "title":"Secure the route","shared":true,"region":0,"first":"Open",
        "final_step":"Defeat","ending":"The way is clear.","reward":3
    }]}));
    bp.settings.dice.threshold = Some(100);
    bp.rules.push(
        serde_json::from_value(json!({
            "when":"Open","chance":100,"min_level":1,"effect":"Supply","amount":1,"text":"Airlock cache"
        }))
        .unwrap(),
    );
    bp.validate().unwrap();
    for id in [1, 2] {
        w.act(id, Action::Interact { at: START - WIDTH }, &bp, 0).unwrap();
    }
    for turn in 0..6 {
        w.act(1 + turn % 2, Action::Strike, &bp, (turn + 1) * 1000).unwrap();
    }
    assert_eq!(w.view(3, &bp, 6000).unwrap()["life"]["errands"][0]["stage"], 2);
    assert_eq!(w.actors[&1].supplies, 3);
    assert_eq!(w.actors[&2].supplies, 4);
    assert_eq!(w.actors[&2].xp, bp.roster.victory_xp + 3);
}

#[test]
fn malformed_calendar_resident_and_priority_inputs_are_rejected() {
    let (_, mut bp) = setup(json!({"season_days":1,"seasons":["Dry","Wet"],"forecast":["Fog","Clear"]}));
    bp.settings.living.seasons.clear();
    assert!(bp.validate().is_err());
    bp.settings.living = Living::default();
    bp.settings.living.priorities = vec![3];
    assert!(bp.validate().is_err());
    bp.settings.living = Living::default();
    bp.settings
        .living
        .residents
        .push(serde_json::from_value(resident("Rogue", usize::MAX)).unwrap());
    assert!(bp.validate().is_err());
}

#[test]
fn hybrid_clock_advances_weather_but_holds_arrival_until_players_return() {
    let (mut w, mut bp) = setup(json!({"season_days":1,"seasons":["Dry","Wet"],"forecast":["Fog","Clear"]}));
    bp.settings.living.travel.minutes = 3;
    bp.settings.living.travel.offline = true;
    w.act(1, Action::Travel { region: 1 }, &bp, 0).unwrap();
    assert_eq!(w.weather(&bp), "Fog");
    w.tick(&bp, 24 * 60_000);
    assert_eq!(w.weather(&bp), "Clear");
    assert_eq!(w.actors[&1].region, 0);
    w.act(1, Action::Heartbeat, &bp, 24 * 60_000).unwrap();
    w.tick(&bp, 24 * 60_000 + 1);
    assert_eq!(w.actors[&1].region, 1);
    assert_eq!(w.view(1, &bp, 24 * 60_000 + 1).unwrap()["life"]["season"], "Wet");
}

#[test]
fn npc_trust_and_news_respect_walls_and_private_memories() {
    let (mut w, bp) = setup(json!({"residents":[resident("Near",0),resident("Hidden",0)]}));
    w.act(1, order(Order::Gift { resident: 0 }), &bp, 0).unwrap();
    assert_eq!(w.view(1, &bp, 1).unwrap()["life"]["residents"][0]["trust"], 1);
    assert!(w.view(2, &bp, 1).unwrap()["life"]["residents"][0]["trust"].is_null());
    assert!(w.act(1, order(Order::Gift { resident: 0 }), &bp, 2000).is_err());
    w.actors.get_mut(&2).unwrap().at = START - 1;
    w.regions[0].tiles[START] = Tile::Wall;
    assert!(
        w.view(2, &bp, 2500).unwrap()["life"]["residents"]
            .as_array()
            .unwrap()
            .is_empty()
    );
    assert!(w.act(2, talk(0), &bp, 2600).is_err());
}

#[test]
fn calendar_catches_up_once_respects_regions_and_survives_load() {
    let event = |region: Option<usize>, repeat: &str, message: &str| json!({"region":region,"hour":9,"day":1,"repeat":repeat,"benefit":"Supply","amount":1,"message":message});
    let (mut w, mut bp) =
        setup(json!({"calendar":[event(Some(0),"Daily","Local market"),event(None,"Once","Opening")]}));
    bp.settings.persistence = Persistence::Continuous;
    w.act(2, Action::Travel { region: 1 }, &bp, 100).unwrap();
    w.tick(&bp, 59_999);
    assert_eq!(w.actors[&1].supplies, 3);
    w.tick(&bp, 60_000);
    assert_eq!(w.actors[&1].supplies, 5);
    assert_eq!(w.actors[&2].supplies, 4);
    assert!(!w.view(2, &bp, 60_000).unwrap().to_string().contains("Local market"));
    let mut copy: World = serde_json::from_value(serde_json::to_value(w).unwrap()).unwrap();
    copy.tick(&bp, 60_000);
    assert_eq!(copy.actors[&1].supplies, 5);
    copy.tick(&bp, 60_000 * 24 * 80);
    assert_eq!(copy.actors[&1].supplies, 6);
    assert_eq!(copy.actors[&2].supplies, 4);
    assert!(!copy.public_scene(&bp).to_string().contains("Local market"));
}

#[test]
fn seasonal_and_yearly_events_use_the_authored_calendar() {
    let event =
        |repeat: &str| json!({"hour":8,"day":1,"repeat":repeat,"benefit":"Supply","amount":1,"message":"Supply drop"});
    let (mut w, mut bp) = setup(
        json!({"season_days":2,"seasons":["Ash","Rain"],"calendar":[event("Seasonal"), event("Yearly"),event("Weekly")]}),
    );
    bp.settings.persistence = Persistence::Continuous;
    for (day, expected) in [(0, 6), (1, 6), (2, 7), (4, 9), (6, 10), (7, 11)] {
        w.tick(&bp, day * 24 * 60_000);
        assert_eq!(w.actors[&1].supplies, expected);
    }
    bp.settings.living.calendar[0].hour = 24;
    assert!(bp.validate().is_err());
    bp.settings.living.calendar[0].hour = 1;
    bp.settings.living.calendar[0].region = Some(3);
    assert!(bp.validate().is_err());
    bp.settings.living.calendar = vec![bp.settings.living.calendar[1].clone(); 17];
    assert!(bp.validate().is_err());
}

fn succession() -> (World, Blueprint) {
    let mut ruler = resident("Regent", 0);
    ruler["hostile"] = json!(true);
    let quest = |shared, alternative| json!({"title":"Succession","shared":shared,"region":0,"first":"Speak","final_step":"Discover","ending":"Coronation","reward":3,"loss":{"resident":0,"outcome":"The crown is lost.","alternative":alternative}});
    setup(
        json!({"residents":[ruler,resident("Clerk",0),resident("Outsider",1)],"errands":[quest(false,None),quest(true,Some("Speak"))]}),
    )
}

#[test]
fn losing_a_resident_changes_all_unfinished_stories_without_revealing_remote_locations() {
    let (mut w, bp) = succession();
    w.act(2, talk(0), &bp, 0).unwrap();
    w.act(1, Action::Challenge { resident: 0 }, &bp, 200).unwrap();
    assert_eq!(w.view(1, &bp, 200).unwrap()["combat"]["enemy"], "Regent");
    assert!(w.set_removed(&bp, 0, true).is_err());
    w.act(1, Action::Strike, &bp, 500).unwrap();
    w.act(1, Action::Strike, &bp, 900).unwrap();
    assert_eq!(w.removed_residents(), vec![0]);
    assert!(w.act(3, talk(0), &bp, 2000).is_err());
    assert!(w.act(3, Action::Challenge { resident: 0 }, &bp, 2500).is_err());
    let state = w.view(2, &bp, 2600).unwrap();
    assert_eq!(state["life"]["errands"][0]["stage"], 3);
    assert_eq!(state["life"]["errands"][1]["step"], "Speak");
    assert!(!state.to_string().contains("Outsider"));
    let mut copy: World = serde_json::from_value(serde_json::to_value(w).unwrap()).unwrap();
    copy.set_removed(&bp, 0, false).unwrap();
    copy.act(2, talk(1), &bp, 3500).unwrap();
    assert_eq!(copy.actors[&2].xp, 3);
    let state = copy.view(3, &bp, 3600).unwrap();
    assert_eq!(state["life"]["errands"][0]["stage"], 3);
    assert_eq!(state["life"]["errands"][1]["stage"], 2);
}

#[test]
fn only_adjacent_hostile_residents_can_be_challenged() {
    let (mut w, mut bp) = succession();
    assert!(w.act(1, Action::Challenge { resident: 1 }, &bp, 0).is_err());
    w.actors.get_mut(&1).unwrap().at = START - 1;
    assert!(w.act(1, Action::Challenge { resident: 0 }, &bp, 250).is_err());
    bp.settings.living.residents[2].hostile = true;
    assert!(w.act(1, Action::Challenge { resident: 2 }, &bp, 500).is_err());
    w.set_removed(&bp, 0, true).unwrap();
    assert!(
        w.view(1, &bp, 500).unwrap()["life"]["residents"]
            .as_array()
            .unwrap()
            .iter()
            .all(|r| r["name"] != "Regent")
    );
    bp.settings.living.errands[0].loss.as_mut().unwrap().resident = usize::MAX;
    assert!(bp.validate().is_err());
}

#[test]
fn a_catch_up_tick_delivers_local_notices_only_where_travelers_were_when_sent() {
    let event = |region, hour, message: &str| json!({"region":region,"hour":hour,"day":1,"repeat":"Once","benefit":"Supply","amount":1,"message":message});
    let (mut w, mut bp) = setup(json!({"calendar":[
        event(0,9,"Departure hall"),event(1,9,"Early arrivals"),
        event(1,10,"At landing"),event(0,11,"After departure")
    ]}));
    bp.settings.persistence = Persistence::Continuous;
    bp.settings.living.travel.minutes = 120;
    bp.settings.living.travel.offline = true;
    w.act(1, Action::Travel { region: 1 }, &bp, 0).unwrap();
    let mut gradual = w.clone();
    for t in [60_000, 120_000, 180_000] {
        gradual.tick(&bp, t);
    }
    w.tick(&bp, 180_000);
    let journal = &w.actors[&1].journal;
    assert_eq!(journal, &gradual.actors[&1].journal);
    assert!(journal.iter().any(|m| m == "Departure hall"));
    assert!(journal.iter().any(|m| m == "At landing"));
    assert!(!journal.iter().any(|m| m == "Early arrivals" || m == "After departure"));
    assert_eq!(w.actors[&1].supplies, 5);
}

#[test]
fn a_later_cure_cannot_erase_earlier_damage_but_wins_at_a_tie() {
    let (mut w, mut bp) = setup(
        json!({"calendar":[{"day":1,"hour":10,"repeat":"Once","benefit":"Cure","amount":1,"message":"Antidote"}]}),
    );
    bp.settings.persistence = Persistence::Continuous;
    w.actors.get_mut(&1).unwrap().infected = true;
    w.regions[0].tiles[99] = Tile::Guide;
    for minutes in [30, 120, 150] {
        bp.rules.push(
            serde_json::from_value(json!({
                "when":"Speak","condition":"Infected","delay_minutes":minutes,
                "chance":100,"min_level":1,"effect":"Harm","amount":2,"text":"Fever"
            }))
            .unwrap(),
        );
    }
    w.act(1, Action::Interact { at: 99 }, &bp, 0).unwrap();
    let mut gradual = w.clone();
    for t in [30_000, 60_000, 120_000, 150_000] {
        gradual.tick(&bp, t);
    }
    w.tick(&bp, 150_000);
    // An earlier two-point hit and one hour of infection precede the cure.
    assert_eq!(w.actors[&1].hp, 17);
    assert_eq!(w.actors[&1].journal, gradual.actors[&1].journal);
    assert!(!w.actors[&1].infected);
}

#[test]
fn rest_rules_resolve_at_the_actual_completion_time_and_never_duplicate_pending_timers() {
    let (mut w, mut bp) = setup(json!({}));
    bp.settings.persistence = Persistence::Continuous;
    bp.settings.rest_seconds = 5;
    bp.rules.push(
        serde_json::from_value(json!({
            "when":"Rest","delay_minutes":30,"chance":100,"min_level":1,
            "effect":"Supply","amount":1,"text":"Meal"
        }))
        .unwrap(),
    );
    w.act(1, Action::Rest, &bp, 0).unwrap();
    w.tick(&bp, 5_000);
    w.act(1, Action::Rest, &bp, 5_000).unwrap();
    w.tick(&bp, 50_000);
    assert_eq!(w.actors[&1].supplies, 4);
    w.act(1, Action::Rest, &bp, 50_000).unwrap();
    w.tick(&bp, 90_000);
    assert_eq!(w.actors[&1].supplies, 5);
}

#[test]
fn lethal_rule_cancels_a_later_craft_in_the_same_tick() {
    let (mut w, mut bp) = setup(json!({}));
    bp.settings.death = Death::Revive;
    w.regions[0].tiles[99] = Tile::Guide;
    bp.rules.push(
        serde_json::from_value(json!({
            "when":"Speak","delay_minutes":5,"chance":100,"min_level":1,
            "effect":"Harm","amount":20
        }))
        .unwrap(),
    );
    w.act(1, Action::Interact { at: 99 }, &bp, 0).unwrap();
    w.act(1, order(Order::Begin { task: Task::Craft }), &bp, 3100).unwrap();
    w.tick(&bp, 15_000);
    assert_eq!(w.actors[&1].hp, 0);
    assert!(!w.actors[&1].journal.iter().any(|note| note.contains("Crafted")));
    assert!(w.actors[&1].personal.work.is_empty());
}

#[test]
fn first_command_resolves_held_events_before_instant_travel() {
    let (mut w, bp) = setup(json!({"calendar":[{"day":1,"hour":9,"repeat":"Once","region":0,
        "message":"Last call","amount":1,"benefit":"Notice"}]}));
    w.tick_for_command(&bp, 90_000);
    w.act(1, Action::Travel { region: 1 }, &bp, 90_000).unwrap();
    assert_eq!(w.actors[&1].region, 1);
    assert!(w.actors[&1].journal.iter().any(|line| line == "Last call"));
}
