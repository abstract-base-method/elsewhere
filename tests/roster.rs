use app::game::*;
use serde_json::{Value, json};
use std::collections::BTreeSet;

const NOW: u64 = 100_000;
fn blueprint() -> Blueprint {
    let mut tiles = vec![Tile::Floor; SIZE];
    tiles[START] = Tile::Camp;
    tiles[START + 1] = Tile::Cache;
    let bp: Blueprint = serde_json::from_value(json!({
        "theme":0,"seed":1,"regions":[{"name":"Camp","tiles":tiles}],
        "classes":["Scout","Knight"],"settings":{"difficulty":1},"rules":[],
        "roster":{"slots":2,"companions":true,"simultaneous":true,"sharing":true,
            "imports":true,"points":3,"species":["Elf"],"wounds":true,
            "presets":[{"name":"Quill","class":"Scout","origin":{"species":"Elf","attributes":[1,0,2]}}],
            "items":[{"name":"Elixir","effect":"Heal","strength":3}],
            "talents":[{"name":"Aim","level":1,"cost":1,"class":0,"skill":"Force"},
            {"name":"Parry","level":2,"cost":2,"prerequisite":0,"skill":"Finesse"}]
        }
    }))
    .unwrap();
    bp.validate().unwrap();
    bp
}

#[test]
fn assignments_lock_the_identity_before_entry() {
    let mut bp = blueprint();
    bp.roster.creation = Creation::Assigned;
    let mut w = World::new(&bp, NOW);
    assert!(w.enter(1, "Fake", 1, &bp, NOW).is_err());
    assert!(w.assign(1, Some(2), &bp).is_err());
    w.assign(1, Some(0), &bp).unwrap();
    w.enter(1, "Fake", 1, &bp, NOW).unwrap();
    let a = &w.actors[&1];
    assert_eq!(a.name, "Quill");
    assert_eq!(a.class, "Scout");
    assert_eq!(a.build.origin.attributes, [1, 0, 2]);
    assert!(w.assign(1, None, &bp).is_err());
}

#[test]
fn imports_revalidate_choices_and_never_accept_state() {
    let bp = blueprint();
    let mut w = World::new(&bp, NOW);
    let profile = |theme, hero| Some(Profile::Import { theme, hero });
    let hero = bp.roster.presets[0].clone();
    let mut forged = json!({"mode":"Import","theme":0,"hero":hero});
    forged["hero"]["xp"] = json!(500);
    assert!(serde_json::from_value::<Profile>(forged).is_err());
    assert!(
        w.enter_with_profile(1, "X", 1, profile(2, hero.clone()), &bp, NOW)
            .is_err()
    );
    let mut invalid = hero.clone();
    invalid.origin.attributes = [3, 1, 0];
    assert!(
        w.enter_with_profile(1, "X", 1, profile(0, invalid.clone()), &bp, NOW)
            .is_err()
    );
    invalid.origin.attributes = [0; 3];
    invalid.origin.species = Some("Unlisted".into());
    assert!(w.enter_with_profile(1, "X", 1, profile(0, invalid), &bp, NOW).is_err());
    w.enter_with_profile(1, "X", 1, profile(0, hero), &bp, NOW).unwrap();
    assert_eq!(w.actors[&1].xp, 0);
    assert_eq!(w.actors[&1].name, "Quill");
    let mut classless = bp.clone();
    classless.roster.classless = true;
    assert!(classless.validate().is_err());
    classless.roster.presets.clear();
    classless.roster.talents.clear();
    classless.validate().unwrap();
    w.enter(2, "Independent", 1, &classless, NOW).unwrap();
    assert_eq!(w.actors[&2].class, "Independent");
}

fn recruit(companion: bool) -> RosterOrder {
    RosterOrder::Recruit {
        character: "Fox".into(),
        class: 1,
        companion,
        profile: None,
    }
}
fn second(w: &World, bp: &Blueprint) -> Id {
    w.roster_sheet(1, bp)["heroes"][1]["id"].as_u64().unwrap()
}

#[test]
fn companions_follow_and_obey_only_authorized_directives() {
    let bp = blueprint();
    let mut w = World::new(&bp, NOW);
    w.enter(1, "Wolf", 0, &bp, NOW).unwrap();
    w.enter(2, "Fawn", 0, &bp, NOW).unwrap();
    w.command_roster(1, recruit(true), &bp, NOW).unwrap();
    assert!(w.command_roster(1, recruit(false), &bp, NOW).is_err());
    let actor = second(&w, &bp);
    assert_eq!(w.owner_of(actor), 1);
    assert_eq!(w.roster_sheet(2, &bp)["heroes"].as_array().unwrap().len(), 1);
    let direct = || RosterOrder::Direct {
        actor,
        order: CompanionOrder::Move { to: START + WIDTH + 1 },
    };
    assert!(w.command_roster(2, direct(), &bp, NOW).is_err());
    for step in 1..=2 {
        w.act(
            1,
            Action::Move {
                to: START + step * WIDTH,
            },
            &bp,
            NOW + 1000 * step as u64,
        )
        .unwrap();
    }
    assert_eq!(w.actors[&actor].at, START + WIDTH);
    w.command_roster(1, direct(), &bp, NOW + 3000).unwrap();
    assert_eq!(w.actors[&actor].at, START + WIDTH + 1);
    assert_eq!(w.focus(1), 1);
}

#[test]
fn shared_control_routes_changes_to_accounts_and_revokes_on_restore() {
    let bp = blueprint();
    let mut w = World::new(&bp, NOW);
    for id in 1..=3 {
        w.enter(id, "Hero", 0, &bp, NOW).unwrap();
    }
    w.command_roster(1, recruit(false), &bp, NOW).unwrap();
    let actor = second(&w, &bp);
    let focus = || RosterOrder::Focus { actor };
    let share = |target| RosterOrder::Share { actor, target };
    assert!(w.command_roster(2, focus(), &bp, NOW).is_err());
    assert!(w.command_roster(1, share(Some(2)), &bp, NOW).is_err());
    w.command_roster(1, focus(), &bp, NOW).unwrap();
    assert_eq!(
        w.command_roster(1, share(Some(2)), &bp, NOW).unwrap(),
        BTreeSet::from([2])
    );
    w.command_roster(2, focus(), &bp, NOW).unwrap();
    assert_eq!(w.focus(2), actor);
    assert!(w.command_roster(2, share(Some(3)), &bp, NOW).is_err());
    assert_eq!(w.recipients(BTreeSet::from([actor]), 3, 3), BTreeSet::from([1, 2]));
    let mut saved: World = serde_json::from_value(serde_json::to_value(&w).unwrap()).unwrap();
    saved.clear_shares();
    assert_eq!(saved.focus(2), 2);
    assert_eq!(saved.focus(1), actor);
    assert!(saved.command_roster(2, focus(), &bp, NOW).is_err());
    assert_eq!(w.command_roster(1, share(None), &bp, NOW).unwrap(), BTreeSet::from([2]));
    assert_eq!(w.focus(2), 2);
    w.command_roster(1, share(Some(2)), &bp, NOW).unwrap();
    w.revoke_shares(1);
    assert!(w.command_roster(2, focus(), &bp, NOW).is_err());
}

#[test]
fn camp_switch_requires_retreat_without_simultaneous_control() {
    let mut bp = blueprint();
    bp.roster.simultaneous = false;
    let mut w = World::new(&bp, NOW);
    w.enter(1, "Ash", 0, &bp, NOW).unwrap();
    assert!(w.command_roster(1, recruit(true), &bp, NOW).is_err());
    w.command_roster(1, recruit(false), &bp, NOW).unwrap();
    let actor = second(&w, &bp);
    assert!(!w.actors[&actor].online(NOW));
    w.act(1, Action::Move { to: START + WIDTH }, &bp, NOW).unwrap();
    assert!(w.command_roster(1, RosterOrder::Focus { actor }, &bp, NOW).is_err());
    w.act(1, Action::Move { to: START }, &bp, NOW + 1000).unwrap();
    w.command_roster(1, RosterOrder::Focus { actor }, &bp, NOW + 1000)
        .unwrap();
    assert_eq!(w.focus(1), actor);
    assert!(!w.actors[&1].online(NOW + 1000));
}

#[test]
fn talents_check_class_prerequisites_level_and_supplies() {
    let mut bp = blueprint();
    let mut w = World::new(&bp, NOW);
    w.enter(1, "Quill", 0, &bp, NOW).unwrap();
    w.enter(2, "Clay", 1, &bp, NOW).unwrap();
    let learn = |talent| Action::Learn { talent };
    assert!(w.act(2, learn(0), &bp, NOW).is_err());
    assert!(w.act(1, learn(1), &bp, NOW).is_err());
    w.act(1, learn(0), &bp, NOW + 1000).unwrap();
    assert!(w.act(1, learn(0), &bp, NOW + 2000).is_err());
    assert!(w.act(1, learn(1), &bp, NOW + 3000).is_err());
    w.actors.get_mut(&1).unwrap().xp = 10;
    w.act(1, learn(1), &bp, NOW + 4000).unwrap();
    assert_eq!(w.actors[&1].supplies, 0);
    assert_eq!(w.actors[&1].build.talents, [0, 1]);
    bp.roster.talents[0].prerequisite = Some(1);
    assert!(bp.validate().is_err());
}

#[test]
fn consumables_are_single_use_and_transformations_apply_once() {
    let mut bp = blueprint();
    bp.settings.death = Death::Transform;
    let mut w = World::new(&bp, NOW);
    w.enter(1, "Reed", 0, &bp, NOW).unwrap();
    w.act(1, Action::Interact { at: START + 1 }, &bp, NOW).unwrap();
    w.actors.get_mut(&1).unwrap().hp = 14;
    w.act(1, Action::Consume { slot: 0 }, &bp, NOW + 1000).unwrap();
    assert_eq!(w.actors[&1].hp, 17);
    assert!(w.act(1, Action::Consume { slot: 0 }, &bp, NOW + 2000).is_err());
    w.actors.get_mut(&1).unwrap().hp = 0;
    w.tick(&bp, NOW + 3000);
    w.tick(&bp, NOW + 4000);
    let a = &w.actors[&1];
    assert_eq!(a.class, "Revenant");
    assert_eq!(a.build.wounds, 1);
    assert_eq!(a.hp, 20);
    assert_eq!(a.at, START);
    assert_eq!(a.supplies, 2);
    let mut legacy = serde_json::to_value(&w).unwrap();
    legacy.as_object_mut().unwrap().remove("roster");
    legacy["actors"]["1"].as_object_mut().unwrap().remove("build");
    let old: World = serde_json::from_value::<World>(legacy).unwrap();
    assert_eq!(old.focus(1), 1);
    assert_eq!(old.roster_sheet(1, &bp)["assigned"], Value::Null);
}

#[test]
fn practice_follows_the_skill_cap_and_progression_switch() {
    let mut bp = blueprint();
    bp.roster.uses_per_rank = 1;
    bp.roster.skill_cap = 1;
    bp.regions[0].tiles[START + 1] = Tile::Gate;
    let mut w = World::new(&bp, NOW);
    w.enter(1, "Wren", 0, &bp, NOW).unwrap();
    w.act(1, Action::Interact { at: START + 1 }, &bp, NOW).unwrap();
    assert_eq!(w.actors[&1].journey.skills, [0, 1, 0]);
    assert!(
        w.act(1, Action::Train { skill: Skill::Finesse }, &bp, NOW + 2000)
            .is_err()
    );
    bp.settings.progression = false;
    assert!(w.act(1, Action::Learn { talent: 0 }, &bp, NOW + 3000).is_err());
    assert!(
        w.act(1, Action::Train { skill: Skill::Force }, &bp, NOW + 4000)
            .is_err()
    );
}

#[test]
fn only_rescuable_characters_can_be_revived() {
    for death in [Death::Revive, Death::Permanent] {
        let mut bp = blueprint();
        bp.settings.death = death;
        let mut w = World::new(&bp, NOW);
        w.enter(1, "Wren", 0, &bp, NOW).unwrap();
        w.enter(2, "Rose", 1, &bp, NOW).unwrap();
        w.actors.get_mut(&1).unwrap().hp = 0;
        w.tick(&bp, NOW + 1000);
        w.tick(&bp, NOW + 2000);
        assert_eq!(w.actors[&1].build.wounds, 1);
        let rescue = w.act(2, Action::Assist { target: 1 }, &bp, NOW + 3000);
        assert_eq!(rescue.is_ok(), matches!(death, Death::Revive));
        assert_eq!(w.actors[&1].build.fallen, rescue.is_err());
    }
}
